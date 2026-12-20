import { describe, expect, test } from 'vitest';
import type { Adapter, Inspection } from '../../../src/contract/connector';
import type { CallContext } from '../../../src/contract/context';
import type { Classification } from '../../../src/contract/http';
import type { Limit } from '../../../src/contract/limiter';
import {
  AdapterId,
  CredentialsPayload,
  Tenant,
} from '../../../src/model/credentials';
import { createError } from '../../../src/model/errors';
import type { LimitRule } from '../../../src/model/options';
import { ConnectorId, LocalDate } from '../../../src/model/primitives';
import { err, ok } from '../../../src/model/result';
import type { Result } from '../../../src/model/result';
import { openCaller } from '../../../src/runtime/call';
import type { Call, Place } from '../../../src/runtime/call';
import { capabilitiesOf } from '../../../src/runtime/capabilities';
import { resolveServices } from '../../../src/runtime/services';
import { FakeClock } from '../../../src/testkit/clock';
import { mockFetch } from '../../../src/testkit/fetch';
import { mockLogger } from '../../../src/testkit/logger';
import { fakeAdapter } from './fake-connector';

const TENANT = Tenant.parse({ tenantId: 'company-1', attributes: { a: 'b' } });
const PAYLOAD = CredentialsPayload.parse({
  layout: 1,
  connectorId: 'fake',
  grantId: 'grant-1',
  access: 'read_write',
  credentials: {
    accessToken: 'token-1',
    accessTokenExpiresAt: '2026-01-01T01:00:00Z',
    attributes: {},
  },
  tenants: [TENANT],
});
const NEW = fakeAdapter({ id: AdapterId.parse('v2') });
const OLD = fakeAdapter({ id: AdapterId.parse('v1') });
const UNAVAILABLE = err(createError('unavailable', { operation: 'x.list' }));

const serve = (adapter: Adapter): Result<Inspection> =>
  ok({ adapterId: adapter.id, capabilities: capabilitiesOf(adapter) });

const classify = ({ status }: { readonly status: number }): Classification =>
  status === 410 ? { kind: 'version_gone' } : { kind: 'ok' };

/** Sends one request, which the vendor answers with the address it was sent to. */
async function send(
  { http }: CallContext,
  path: string,
  retrySafe = true,
): Promise<Result<string>> {
  const url = `https://books.test/${path}`;
  const request = { method: 'GET', url, operation: 'x', retrySafe } as const;
  const answer = await http.text(request, classify);
  return answer.ok ? ok(answer.value.bodyText) : answer;
}

interface Parts {
  /** What each inspection finds, one after the other. */
  readonly found?: readonly Result<Inspection>[];
  readonly adapters?: readonly [Adapter, ...Adapter[]];
  /** The versions that the vendor has ended. */
  readonly gone?: readonly string[];
  readonly rules?: readonly LimitRule[];
  /** What an inspection asks for before it answers. */
  readonly probe?: string;
  /** What the keeper gives, one time after the other. The last goes on. */
  readonly kept?: readonly Result<CredentialsPayload>[];
}

/** Opens a caller, and gives it with what it did. */
async function setup({
  found = [serve(NEW)],
  adapters = [NEW, OLD],
  gone = [],
  kept = [ok(PAYLOAD)],
  rules,
  probe,
}: Parts = {}) {
  const inspected: CallContext[] = [];
  const waitedFor: string[][] = [];
  const logger = mockLogger();
  const { fetch, sent } = mockFetch(({ url }) => {
    const path = new URL(url).pathname.slice(1);
    const status = path === 'refused' ? 401 : 200;
    return { status: gone.includes(path) ? 410 : status, body: path };
  });
  let asked = 0;
  const keep = async () => {
    asked += 1;
    const answer = kept[asked - 1] ?? kept.at(-1);
    return await Promise.resolve(answer ?? ok(PAYLOAD));
  };
  const opened = await openCaller({
    connectorId: ConnectorId.parse('fake'),
    configured: {
      adapters,
      inspect: async ctx => {
        inspected.push(ctx);
        const next = found[inspected.length - 1];
        const seen = probe === undefined ? ok('') : await send(ctx, probe);
        return seen.ok ? (next ?? err(createError('timeout'))) : seen;
      },
    },
    keeper: { current: keep, replace: keep },
    tenant: TENANT,
    ...(rules === undefined ? {} : { rules }),
    owner: {
      connectorId: 'fake',
      tenant: 'company-1',
      grant: 'grant-1',
      app: 'app-1',
    },
    limiter: {
      acquire: async (limits: readonly Limit[]) => {
        waitedFor.push(limits.map(limit => limit.key));
        return await Promise.resolve(() => undefined);
      },
    },
    services: resolveServices({ fetch, logger, clock: new FakeClock() }),
  });
  return { opened, inspected, waitedFor, logger, sent };
}

/** A caller that could be opened. */
async function ready(parts: Parts = {}) {
  const { opened, ...rest } = await setup(parts);
  if (!opened.ok) {
    throw new Error(opened.error.code);
  }
  return { caller: opened.value, ...rest };
}

/** A call that sends one request, to the version of its adapter. */
const call = (
  work: (place: Place) => Promise<Result<string>> = async place =>
    await send(place.ctx, place.adapter.id),
  cursor?: string,
): Call<string> => ({
  operation: 'x.list',
  plan: () => ok({ work, ...(cursor === undefined ? {} : { cursor }) }),
});

const readOn = async ({ ctx, adapter, cursor = 'start' }: Place) =>
  await send(ctx, `${adapter.id}-${cursor}`);
const write = async ({ ctx, adapter }: Place) =>
  await send(ctx, adapter.id, false);
const ignoreAnswer = async ({ ctx, adapter }: Place) => {
  await send(ctx, adapter.id);
  return ok('enough');
};
const askRefused = async ({ ctx }: Place) => await send(ctx, 'refused');
const fail = async () => await Promise.reject(new Error('Oops.'));
const refuse = () => err(createError('unsupported'));

describe('opening', () => {
  test('gives what was found, less what the adapter cannot do', async () => {
    const capabilities = capabilitiesOf(OLD);
    const entry = {
      operations: ['list'],
      fields: {},
      createModes: [],
      modifiedSince: 'none',
      optimisticConcurrency: false,
    } as const;
    const more = { ...capabilities, objects: { item: entry } };
    const { caller } = await ready({
      found: [ok({ adapterId: OLD.id, capabilities: more })],
    });
    expect(caller.capabilities).toStrictEqual(capabilities);
    expect(await caller.run(call())).toStrictEqual(ok('v1'));
  });

  test('hands on why a company could not be inspected', async () => {
    const { opened } = await setup({ found: [] });
    expect(opened).toStrictEqual(err(createError('timeout')));
  });

  test('ends when the inspection itself meets an ended version', async () => {
    const { opened, inspected } = await setup({ probe: 'v2', gone: ['v2'] });
    expect(opened).toMatchObject({ error: { code: 'unavailable' } });
    expect(inspected).toHaveLength(1);
  });

  test('refuses an adapter that the connector does not have', async () => {
    const { opened, logger } = await setup({ adapters: [OLD] });
    expect(opened).toStrictEqual(err(createError('internal')));
    expect(logger.entries).toMatchObject([
      { level: 'error', event: 'adapter_unknown', fields: { adapter: 'v2' } },
    ]);
  });

  test.each([
    ['2026-03-31', 1],
    ['2026-04-02', 0],
  ])('warns when the version ends on %s: %i', async (day, times) => {
    const ending = { ...NEW, retiresOn: LocalDate.parse(day) };
    const { logger } = await setup({ adapters: [ending] });
    const events = logger.entries.map(entry => entry.event);
    expect(events.filter(one => one === 'adapter_retiring')).toHaveLength(
      times,
    );
  });
});

describe('a call', () => {
  test('has what it needs, and waits for the limits of its adapter', async () => {
    const limit = { kind: 'concurrency', scope: 'tenant', limit: 1 } as const;
    const { caller, waitedFor, sent } = await ready({
      adapters: [{ ...NEW, limits: [limit] }],
    });
    const seen: CallContext[] = [];
    const work = async (place: Place) => {
      seen.push(place.ctx);
      return await send(place.ctx, place.adapter.id);
    };
    expect(await caller.run(call(work))).toStrictEqual(ok('v2'));
    expect(seen).toMatchObject([
      {
        tenant: TENANT,
        access: 'read_write',
        credentials: PAYLOAD.credentials,
      },
    ]);
    expect(waitedFor).toStrictEqual([['fake:tenant:company-1:concurrency']]);
    expect(sent[0]?.headers).toMatchObject({ authorization: 'Bearer token-1' });
  });

  test('waits for the limits of the host in place of those', async () => {
    const limit = { kind: 'concurrency', scope: 'grant', limit: 2 } as const;
    const { caller, waitedFor } = await ready({ rules: [limit] });
    await caller.run(call());
    expect(waitedFor).toStrictEqual([['fake:grant:grant-1:concurrency']]);
  });

  test('ends when there are no credentials, before or after a 401', async () => {
    const none = err(createError('auth_required'));
    const refused = err(createError('auth_required', { operation: 'x.list' }));
    expect((await setup({ kept: [none] })).opened).toStrictEqual(none);

    const { caller, sent } = await ready({
      kept: [ok(PAYLOAD), ok(PAYLOAD), ok(PAYLOAD), none],
    });
    expect(await caller.run(call(askRefused))).toStrictEqual(refused);
    expect(sent).toHaveLength(1);
    expect(await caller.run(call())).toStrictEqual(refused);
    expect(sent).toHaveLength(1);
  });

  test('names itself in its error, and sends nothing when its plan fails', async () => {
    const { caller, sent } = await ready();
    const refused = { operation: 'x.list', plan: refuse };
    expect(await caller.run(refused)).toStrictEqual(
      err(createError('unsupported', { operation: 'x.list' })),
    );
    expect(sent).toStrictEqual([]);
  });

  test('stops when the signal of the host aborts, and sends nothing when it already has', async () => {
    const { caller, sent } = await ready();
    const stop = new AbortController();
    const seen: AbortSignal[] = [];
    const work = async (place: Place) => {
      seen.push(place.ctx.signal);
      return await send(place.ctx, place.adapter.id);
    };
    const { signal } = stop;
    expect(await caller.run({ ...call(work), signal })).toStrictEqual(ok('v2'));
    stop.abort();
    expect(seen.map(one => one.aborted)).toStrictEqual([true]);
    expect(await caller.run({ ...call(work), signal })).toStrictEqual(
      err(createError('aborted', { operation: 'x.list' })),
    );
    expect([sent.length, seen.length]).toStrictEqual([1, 1]);
  });

  test('turns what a connector throws into an error', async () => {
    const { caller } = await ready();
    expect(await caller.run(call(fail))).toStrictEqual(
      err(createError('internal', { operation: 'x.list' })),
    );
  });
});

describe('a cursor', () => {
  test('goes on with the adapter that made it', async () => {
    const { caller: older } = await ready({ found: [serve(OLD)] });
    const { caller: newer } = await ready();
    const cursors: string[] = [];
    const keep = async ({ wrap }: Place) => {
      cursors.push(wrap('page-2'));
      return await Promise.resolve(ok(''));
    };
    await older.run(call(keep));
    expect(await newer.run(call(readOn, cursors[0]))).toStrictEqual(
      ok('v1-page-2'),
    );

    const { caller: without } = await ready({ adapters: [NEW] });
    expect(await without.run(call(readOn, cursors[0]))).toStrictEqual(
      err(createError('cursor_expired', { operation: 'x.list' })),
    );
  });

  test('is refused when this connector did not make it', async () => {
    const { caller, sent } = await ready();
    expect(await caller.run(call(readOn, 'page-2'))).toMatchObject({
      error: { code: 'validation_failed', operation: 'x.list' },
    });
    expect(sent).toStrictEqual([]);
  });

  test('ends with the version that made it', async () => {
    const { caller } = await ready({
      found: [serve(NEW), serve(OLD)],
      gone: ['v2-page-2'],
    });
    const cursors: string[] = [];
    const keep = async ({ wrap }: Place) => {
      cursors.push(wrap('page-2'));
      return await Promise.resolve(ok(''));
    };
    await caller.run(call(keep));
    expect(await caller.run(call(readOn, cursors[0]))).toStrictEqual(
      err(createError('cursor_expired', { operation: 'x.list' })),
    );
  });
});

describe('when the vendor has ended the version', () => {
  const moved = { found: [serve(NEW), serve(OLD)], gone: ['v2'] };

  test('the call goes to the version that serves the company now', async () => {
    const { caller, inspected, sent } = await ready(moved);
    expect(await caller.run(call())).toStrictEqual(ok('v1'));
    expect(await caller.run(call())).toStrictEqual(ok('v1'));
    expect(inspected).toHaveLength(2);
    expect(sent).toHaveLength(3);
  });

  test('a write that may have been made is not repeated', async () => {
    const { caller, sent } = await ready(moved);
    expect(await caller.run(call(write))).toStrictEqual(UNAVAILABLE);
    expect(sent).toHaveLength(1);
    expect(await caller.run(call(write))).toStrictEqual(ok('v1'));
  });

  test.each([
    ['the same version is found again', [serve(NEW), serve(NEW)]],
    ['nothing is found', [serve(NEW)]],
  ])('the call ends when %s', async (_name, found) => {
    const { caller, sent } = await ready({ ...moved, found });
    expect(await caller.run(call())).toStrictEqual(UNAVAILABLE);
    expect(sent).toHaveLength(1);
  });

  test('the call is repeated only once', async () => {
    const { caller, inspected } = await ready({ ...moved, gone: ['v1', 'v2'] });
    expect(await caller.run(call())).toStrictEqual(UNAVAILABLE);
    expect(inspected).toHaveLength(2);
  });

  test('a call that got what it wanted is left alone', async () => {
    const { caller, inspected } = await ready(moved);
    expect(await caller.run(call(ignoreAnswer))).toStrictEqual(ok('enough'));
    expect(inspected).toHaveLength(1);
  });
});
