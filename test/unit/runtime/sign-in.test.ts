import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { ConnectorAuth, Grant } from '../../../src/contract/auth';
import type { Connector } from '../../../src/contract/connector';
import { CredentialsPayload } from '../../../src/model/credentials';
import { createError } from '../../../src/model/errors';
import { SavedCredentials, SignInSession } from '../../../src/model/options';
import { ConnectorId, Instant, TenantId } from '../../../src/model/primitives';
import { err, ok } from '../../../src/model/result';
import { BillfoldUsageError } from '../../../src/model/usage-error';
import {
  finishSignIn,
  revokeSignIn,
  startSignIn,
} from '../../../src/runtime/sign-in';
import type { FinishSignInArguments } from '../../../src/runtime/sign-in';
import { unpack } from '../../../src/runtime/text';
import { FakeClock } from '../../../src/testkit/clock';
import { mockFetch } from '../../../src/testkit/fetch';
import type { Answer } from '../../../src/testkit/fetch';
import { mockLogger } from '../../../src/testkit/logger';
import { fakeConnector } from './fake-connector';

const HOUR = 3_600_000;
const REQUEST = {
  method: 'POST',
  url: 'https://books.test/token',
  operation: 'sign_in',
  retrySafe: false,
} as const;
const GRANT: Grant = {
  credentials: {
    accessToken: 'a1',
    accessTokenExpiresAt: Instant.parse('2026-01-01T01:00:00Z'),
    attributes: {},
  },
  tenants: [
    { tenantId: TenantId.parse('t1'), name: 'Acme', attributes: { a: 'b' } },
    { tenantId: TenantId.parse('t2'), attributes: {} },
  ],
};

// What plain JavaScript can pass, where the compiler stops TypeScript.
const asParams = z.custom<FinishSignInArguments['callbackParams']>(() => true);
const asGrant = z.custom<Grant>(() => true);
const asConnector = z.custom<Connector>(() => true);

interface Parts {
  readonly auth?: Partial<ConnectorAuth>;
  readonly id?: string;
  readonly pkce?: boolean;
  readonly answer?: Answer;
}

function setup({ auth = {}, id = 'fake', pkce = true, answer = {} }: Parts) {
  const challenges: (string | undefined)[] = [];
  const exchanged: Parameters<ConnectorAuth['exchange']>[1][] = [];
  const connector = fakeConnector({
    manifest: { id: ConnectorId.parse(id), pkce },
    auth: {
      signInUrl: ({ redirectUri, state, access, pkceChallenge }) => {
        challenges.push(pkceChallenge);
        const query = new URLSearchParams({ redirectUri, state, access });
        return `https://books.test/sign-in?${query.toString()}`;
      },
      exchange: async (_ctx, input) => {
        exchanged.push(input);
        return await Promise.resolve(ok(GRANT));
      },
      ...auth,
    },
  });
  const clock = new FakeClock();
  const { fetch, sent } = mockFetch(() => answer);
  const logger = mockLogger();
  const common = { connector, options: {}, clock, logger, fetch };
  const start = async (redirectUri = 'https://host.test/back') => {
    const access = 'read';
    return await startSignIn({ ...common, access, redirectUri, state: 's1' });
  };
  const finish = async (
    session: string,
    change: Partial<FinishSignInArguments> = {},
  ) =>
    await finishSignIn({
      ...common,
      session: SignInSession.parse(session),
      callbackParams: { code: 'c1' },
      ...change,
    });
  const startedSession = async () => {
    const started = await start();
    return started.ok ? started.value.session : '';
  };
  const signIn = async () => await finish(await startedSession());
  const steps = { start, startedSession, finish, signIn };
  return { ...steps, common, clock, logger, sent, challenges, exchanged };
}

const classify = ({ status }: { readonly status: number }) =>
  ({ kind: status === 410 ? 'version_gone' : 'ok' }) as const;

const exchangeBySending: ConnectorAuth['exchange'] = async ({ http }) => {
  const sent = await http.text({ ...REQUEST, auth: 'none' }, classify);
  return sent.ok ? ok(GRANT) : sent;
};

const throwing = async () => await Promise.reject(new Error('broken'));

// The connector forgot to say how this request signs in.
const exchangeWithBearer: ConnectorAuth['exchange'] = async ({ http }) => {
  const sent = await http.text(REQUEST, classify);
  return sent.ok ? ok(GRANT) : sent;
};

// Signs in, and then ends that sign-in or the one that the text stands for.
const end = async (auth: Partial<ConnectorAuth>, text?: string) => {
  const { signIn, common } = setup({ auth });
  const finished = await signIn();
  const saved = finished.ok ? finished.value.credentials : '';
  const credentials = SavedCredentials.parse(text ?? saved);
  return await revokeSignIn({ ...common, credentials });
};

describe('the start of a sign-in', () => {
  it('gives the address of the sign-in page', async () => {
    expect(await setup({}).start()).toMatchObject({
      ok: true,
      value: {
        url: 'https://books.test/sign-in?redirectUri=https%3A%2F%2Fhost.test%2Fback&state=s1&access=read',
      },
    });
  });

  it('refuses input that is not valid before it asks the connector', async () => {
    const { start, challenges } = setup({});
    expect(await start('back')).toMatchObject({
      error: { code: 'validation_failed', issues: [{ path: 'redirectUri' }] },
    });
    expect(challenges).toEqual([]);
  });
});

describe('the return from the sign-in page', () => {
  it('gives the credentials and the companies', async () => {
    const { signIn, exchanged } = setup({});
    const finished = await signIn();
    expect(finished).toMatchObject({
      ok: true,
      value: {
        companies: [{ companyId: 't1', name: 'Acme' }, { companyId: 't2' }],
      },
    });
    expect(exchanged).toMatchObject([
      { redirectUri: 'https://host.test/back', callbackParams: { code: 'c1' } },
    ]);
    const text = finished.ok ? finished.value.credentials : '';
    expect(unpack(text, CredentialsPayload)).toMatchObject({
      connectorId: 'fake',
      access: 'read',
      ...GRANT,
    });
  });

  it('proves with PKCE that the same app started it', async () => {
    const { signIn, exchanged, challenges } = setup({});
    await signIn();
    await signIn();
    const verifiers = exchanged.map(one => one.pkceVerifier ?? '');
    expect(new Set(verifiers).size).toBe(2);
    expect(challenges).toEqual(
      verifiers.map(one =>
        createHash('sha256').update(one).digest('base64url'),
      ),
    );
  });

  it('leaves PKCE out when the connector does not use it', async () => {
    const { signIn, exchanged, challenges } = setup({ pkce: false });
    await signIn();
    expect(challenges).toEqual([undefined]);
    expect(exchanged[0]).not.toHaveProperty('pkceVerifier');
  });

  it('refuses a session that is over, of another connector, or not one', async () => {
    const wrong = {
      error: { code: 'validation_failed', issues: [{ path: 'session' }] },
    };
    const { startedSession, finish, clock, exchanged } = setup({});
    const session = await startedSession();
    expect(await setup({ id: 'other' }).finish(session)).toMatchObject(wrong);
    expect(await finish('nonsense')).toMatchObject(wrong);
    await clock.advance(HOUR - 1);
    expect(await finish(session)).toMatchObject({ ok: true });
    await clock.advance(1);
    expect(await finish(session)).toMatchObject(wrong);
    expect(exchanged).toHaveLength(1);
  });

  it('refuses callback parameters that are not texts', async () => {
    const { startedSession, finish, exchanged } = setup({});
    const callbackParams = asParams.parse({ code: ['c1', 'c2'] });
    const finished = await finish(await startedSession(), { callbackParams });
    expect(finished).toMatchObject({
      error: { issues: [{ path: 'callbackParams.code' }] },
    });
    expect(exchanged).toEqual([]);
  });

  it('gives not_found when the sign-in reaches no company', async () => {
    const grant = ok({ ...GRANT, tenants: [] });
    const exchange = async () => await Promise.resolve(grant);
    expect(await setup({ auth: { exchange } }).signIn()).toMatchObject({
      error: { code: 'not_found' },
    });
  });

  it('logs what is wrong with a grant that cannot be read', async () => {
    const grant = ok(
      asGrant.parse({ ...GRANT, tenants: [{ tenantId: 't1' }] }),
    );
    const exchange = async () => await Promise.resolve(grant);
    const { signIn, logger } = setup({ auth: { exchange } });
    expect(await signIn()).toEqual(err(createError('response_invalid')));
    expect(logger.entries).toEqual([
      {
        level: 'error',
        event: 'answer_invalid',
        fields: { operation: 'sign_in', paths: 'tenants.0.attributes' },
      },
    ]);
  });
});

describe('a connector that fails during a sign-in', () => {
  it('has its error passed on', async () => {
    const refused = err(createError('auth_required'));
    const exchange = async () => await Promise.resolve(refused);
    expect(await setup({ auth: { exchange } }).signIn()).toEqual(refused);
  });

  it('gives internal, and a line in the log, when it throws', async () => {
    const { signIn, logger } = setup({ auth: { exchange: throwing } });
    expect(await signIn()).toMatchObject({ error: { code: 'internal' } });
    const [entry] = logger.entries;
    expect(entry?.level).toBe('error');
    expect(entry?.fields['error']).toContain('broken');
  });

  it('has the refusal of its options passed on', async () => {
    const { finish, common } = setup({});
    const refused = err(createError('config_invalid'));
    const connector = { ...common.connector, configure: () => refused };
    expect(await finish('s', { connector })).toEqual(refused);
  });

  it('is not used at all when it is not a connector', async () => {
    const connector = asConnector.parse({});
    await expect(setup({}).finish('s', { connector })).rejects.toThrow(
      BillfoldUsageError,
    );
  });

  it.each<[string, Parts, object, number]>([
    [
      'need no bearer token',
      { auth: { exchange: exchangeBySending } },
      { ok: true },
      1,
    ],
    [
      'must say how they sign in',
      { auth: { exchange: exchangeWithBearer } },
      { error: { code: 'internal' } },
      0,
    ],
    [
      'fail when the version of the API has ended',
      { auth: { exchange: exchangeBySending }, answer: { status: 410 } },
      { error: { code: 'unavailable' } },
      1,
    ],
  ])('sends requests that %s', async (_name, parts, result, count) => {
    const { signIn, sent } = setup(parts);
    expect(await signIn()).toMatchObject(result);
    expect(sent).toHaveLength(count);
  });
});

describe('ending a sign-in at the vendor', () => {
  it('gives the connector the credentials', async () => {
    const seen: string[] = [];
    const revoke: ConnectorAuth['revoke'] = async (_ctx, { accessToken }) => {
      seen.push(accessToken);
      return await Promise.resolve(ok(undefined));
    };
    expect(await end({ revoke })).toEqual(ok(undefined));
    expect(seen).toEqual(['a1']);
    expect(await end({ revoke }, 'nonsense')).toMatchObject({
      error: { code: 'auth_required' },
    });
  });

  it('is unsupported when the vendor has no way to do it', async () => {
    expect(await end({})).toMatchObject({ error: { code: 'unsupported' } });
  });
});
