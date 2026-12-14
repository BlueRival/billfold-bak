import { describe, expect, it } from 'vitest';
import type { UpdateCredentials } from '../../../src/contract/update-credentials';
import { CredentialsPayload } from '../../../src/model/credentials';
import type { Credentials } from '../../../src/model/credentials';
import { createError } from '../../../src/model/errors';
import { SavedCredentials } from '../../../src/model/options';
import { ConnectorId } from '../../../src/model/primitives';
import { err, ok } from '../../../src/model/result';
import type { Result } from '../../../src/model/result';
import {
  createCredentialKeeper,
  packCredentials,
} from '../../../src/runtime/credentials';
import type { KeeperSettings } from '../../../src/runtime/credentials';
import { FakeClock } from '../../../src/testkit/clock';
import { mockLogger } from '../../../src/testkit/logger';

const NEVER = new AbortController().signal;
const FRESH = '2026-01-01T00:30:00Z';
const OLD = '2026-01-01T00:01:00Z';

function payload(
  accessToken: string,
  accessTokenExpiresAt: string,
  connectorId = 'fake',
): CredentialsPayload {
  return CredentialsPayload.parse({
    layout: 1,
    connectorId,
    grantId: 'grant-1',
    access: 'read',
    credentials: { accessToken, accessTokenExpiresAt, attributes: {} },
    tenants: [{ tenantId: 'company-1', attributes: {} }],
  });
}

// A host with one saved text and a lock on it, and a vendor that gives token-2, token-3 and so on.
function setup(first: CredentialsPayload) {
  const clock = new FakeClock();
  const logger = mockLogger();
  const host = { saved: packCredentials(first), updates: 0 };
  const asked: string[] = [];
  // The host's lock: each update waits for the end of the one before it.
  let last: Promise<SavedCredentials> = Promise.resolve(host.saved);
  const updateCredentials: UpdateCredentials = async refresh => {
    host.updates += 1;
    last = last.then(async () => {
      host.saved = await refresh(host.saved);
      return host.saved;
    });
    return await last;
  };
  const renew = async (old: Credentials): Promise<Result<Credentials>> => {
    asked.push(old.accessToken);
    await clock.sleep(100, NEVER);
    const token = `token-${String(asked.length + 1)}`;
    return ok(payload(token, FRESH).credentials);
  };
  const open = (change: Partial<KeeperSettings> = {}) =>
    createCredentialKeeper(first, {
      connectorId: ConnectorId.parse('fake'),
      renew,
      updateCredentials,
      clock,
      logger,
      ...change,
    });
  return { clock, logger, host, asked, updateCredentials, open };
}

const withToken = (accessToken: string): object => ({
  ok: true,
  value: { credentials: { accessToken } },
});
const failure = (code: string): object => ({ ok: false, error: { code } });

describe('credentials that expire', () => {
  it('are used as they are while more than 120 seconds are left', async () => {
    const { clock, host, open } = setup(payload('token-1', OLD));
    const early = open({ clock: new FakeClock('2025-12-31T23:58:59Z') });
    expect(await early.current(NEVER)).toMatchObject(withToken('token-1'));
    expect(host.updates).toBe(0);
    const late = open({ clock });
    await clock.run(late.current(NEVER));
    expect(host.updates).toBe(1);
  });

  it('are refreshed once for two calls at once', async () => {
    const { clock, host, asked, open } = setup(payload('token-1', OLD));
    const keeper = open();
    const both = Promise.all([keeper.current(NEVER), keeper.current(NEVER)]);
    expect(await clock.run(both)).toMatchObject([
      withToken('token-2'),
      withToken('token-2'),
    ]);
    expect(await keeper.current(NEVER)).toMatchObject(withToken('token-2'));
    expect(asked).toEqual(['token-1']);
    expect(host.updates).toBe(1);
    expect(host.saved).toBe(packCredentials(payload('token-2', FRESH)));
    expect(clock.sleeping).toBe(0);
  });

  it('are refreshed once for two handles that share them', async () => {
    const { clock, host, asked, open } = setup(payload('token-1', OLD));
    const both = Promise.all([open().current(NEVER), open().current(NEVER)]);
    expect(await clock.run(both)).toMatchObject([
      withToken('token-2'),
      withToken('token-2'),
    ]);
    expect(asked).toEqual(['token-1']);
    expect(host.updates).toBe(2);
  });
});

describe('a token that was refused', () => {
  it('is replaced once, although it has not expired', async () => {
    const { clock, asked, open } = setup(payload('token-1', FRESH));
    const keeper = open();
    const both = Promise.all([
      keeper.replace('token-1', NEVER),
      keeper.replace('token-1', NEVER),
    ]);
    await clock.run(both);
    // A call whose answer comes late finds the new token already there.
    expect(await keeper.replace('token-1', NEVER)).toMatchObject(
      withToken('token-2'),
    );
    expect(asked).toEqual(['token-1']);
  });

  it('is replaced by what another server has saved', async () => {
    const { clock, host, asked, open } = setup(payload('token-1', FRESH));
    host.saved = packCredentials(payload('token-9', FRESH));
    expect(await clock.run(open().replace('token-1', NEVER))).toMatchObject(
      withToken('token-9'),
    );
    expect(asked).toEqual([]);
  });
});

describe('a refresh that fails', () => {
  it.each(['auth_required', 'unavailable'] as const)(
    'leaves the saved text as it was and says why: %s',
    async code => {
      const { clock, host, open } = setup(payload('token-1', OLD));
      const before = host.saved;
      const keeper = open({
        renew: async () => await Promise.resolve(err(createError(code))),
      });
      expect(await clock.run(keeper.current(NEVER))).toMatchObject(
        failure(code),
      );
      expect(host.saved).toBe(before);
    },
  );

  it('leaves the saved text as it was when the connector throws', async () => {
    const { clock, host, logger, open } = setup(payload('token-1', OLD));
    const before = host.saved;
    const keeper = open({
      renew: async () => await Promise.reject(new Error('a bug')),
    });
    expect(await clock.run(keeper.current(NEVER))).toMatchObject(
      failure('internal'),
    );
    expect(host.saved).toBe(before);
    expect(logger.entries).toMatchObject([
      { level: 'error', event: 'credentials_refresh_failed' },
    ]);
  });

  it('is over after 20 seconds', async () => {
    const { clock, host, open } = setup(payload('token-1', OLD));
    const start = clock.now();
    const before = host.saved;
    const signals: AbortSignal[] = [];
    const keeper = open({
      renew: async (_old, signal) => {
        signals.push(signal);
        return await new Promise<never>(() => {});
      },
    });
    expect(await clock.run(keeper.current(NEVER))).toMatchObject(
      failure('timeout'),
    );
    expect(clock.now() - start).toBe(20_000);
    expect(signals[0]?.aborted).toBe(true);
    expect(host.saved).toBe(before);
  });

  it('is tried again by the next call when the host could not save', async () => {
    const { clock, logger, updateCredentials, open } = setup(
      payload('token-1', OLD),
    );
    let broken = true;
    const keeper = open({
      updateCredentials: async refresh => {
        if (broken) {
          throw new Error('the database is down');
        }
        return await updateCredentials(refresh);
      },
    });
    expect(await clock.run(keeper.current(NEVER))).toMatchObject(
      failure('unavailable'),
    );
    expect(logger.entries).toMatchObject([
      { level: 'error', event: 'update_credentials_failed' },
    ]);
    broken = false;
    expect(await clock.run(keeper.current(NEVER))).toMatchObject(
      withToken('token-2'),
    );
  });
});

describe('what the host does with the refresh', () => {
  it('may call it twice with the same text, as a repeated transaction does', async () => {
    const { clock, host, asked, open } = setup(payload('token-1', OLD));
    const keeper = open({
      updateCredentials: async refresh => {
        const first = await refresh(host.saved);
        const second = await refresh(host.saved);
        expect(second).toBe(first);
        return second;
      },
    });
    expect(await clock.run(keeper.current(NEVER))).toMatchObject(
      withToken('token-2'),
    );
    expect(asked).toEqual(['token-1']);
  });

  it.each([
    ['good', packCredentials(payload('token-5', FRESH)), withToken('token-5')],
    [
      'too old',
      packCredentials(payload('token-5', OLD)),
      failure('unavailable'),
    ],
  ])(
    'may return other text without calling it, when that is %s',
    async (_what, text, expected) => {
      const { clock, open } = setup(payload('token-1', OLD));
      const keeper = open({
        updateCredentials: async () => await Promise.resolve(text),
      });
      expect(await clock.run(keeper.current(NEVER))).toMatchObject(expected);
    },
  );

  it.each([
    ['another connector', packCredentials(payload('token-1', OLD, 'other'))],
    ['nobody', SavedCredentials.parse('not credentials')],
  ])('sends nothing for the credentials of %s', async (_who, text) => {
    const { clock, host, asked, open } = setup(payload('token-1', OLD));
    host.saved = text;
    expect(await clock.run(open().current(NEVER))).toMatchObject(
      failure('auth_required'),
    );
    expect(asked).toEqual([]);
    expect(host.saved).toBe(text);
  });
});

describe('a call that is aborted while it waits', () => {
  it('ends at once, and the refresh goes on for the others', async () => {
    const { clock, open } = setup(payload('token-1', OLD));
    const keeper = open();
    const stop = new AbortController();
    const one = keeper.current(stop.signal);
    const other = keeper.current(NEVER);
    await clock.advance(50);
    stop.abort();
    expect(await one).toMatchObject(failure('aborted'));
    expect(await clock.run(other)).toMatchObject(withToken('token-2'));
    expect(await keeper.replace('token-2', stop.signal)).toMatchObject(
      failure('aborted'),
    );
  });
});
