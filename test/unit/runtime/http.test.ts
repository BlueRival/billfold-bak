import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Classification, HttpRequest } from '../../../src/contract/http';
import type { RequestEvent } from '../../../src/contract/events';
import { createError } from '../../../src/model/errors';
import { err, ok } from '../../../src/model/result';
import { createHttpClient } from '../../../src/runtime/http';
import type { HttpSettings } from '../../../src/runtime/http';
import { createMemoryLimiter } from '../../../src/runtime/limiter';
import { FakeClock } from '../../../src/testkit/clock';
import { mockFetch } from '../../../src/testkit/fetch';
import type { Answer } from '../../../src/testkit/fetch';
import { mockLogger } from '../../../src/testkit/logger';

const READ: HttpRequest = {
  method: 'GET',
  url: 'https://books.test/invoices',
  operation: 'invoice.list',
  retrySafe: true,
};
const WRITE: HttpRequest = {
  ...READ,
  method: 'POST',
  operation: 'invoice.create',
  retrySafe: false,
};

// What the mock vendor means by its statuses.
const MEANINGS: Readonly<Record<number, Classification>> = {
  200: { kind: 'ok' },
  401: { kind: 'error', code: 'auth_required', vendorCode: 'E401' },
  410: { kind: 'version_gone' },
  422: {
    kind: 'error',
    code: 'rejected',
    paths: ['lines.0.accountId'],
    vendorCode: 'E9',
  },
  429: { kind: 'retry', reason: 'rate_limited', afterMs: 7000 },
  430: { kind: 'retry', reason: 'quota_exhausted', afterMs: 3_600_000 },
  423: {
    kind: 'error',
    code: 'rejected',
    reason: 'period_closed',
    retryAfterMs: 5,
  },
  503: { kind: 'retry', reason: 'unavailable' },
};
// A classifier that a request brings in place of the client's own.
const instead = (): Classification => ({ kind: 'error', code: 'not_found' });

const classify = ({ status }: { readonly status: number }): Classification =>
  MEANINGS[status] ?? { kind: 'error', code: 'internal' };

// A client whose vendor gives these answers in turn, and then goes on giving the last one.
function setup(answers: readonly Answer[], change: Partial<HttpSettings> = {}) {
  const clock = new FakeClock();
  const start = clock.now();
  const times: number[] = [];
  const events: RequestEvent[] = [];
  const refused: string[] = [];
  const gone: boolean[] = [];
  const vendor = mockFetch(() => {
    times.push(clock.now() - start);
    return answers[times.length - 1] ?? answers.at(-1) ?? 'silence';
  });
  const logger = mockLogger();
  const client = createHttpClient({
    fetch: vendor.fetch,
    clock,
    random: () => 0.5,
    limiter: createMemoryLimiter(clock),
    limits: [],
    signal: new AbortController().signal,
    logger,
    onRequest: event => {
      events.push(event);
    },
    tokens: {
      current: async () => await Promise.resolve(ok('token-1')),
      replace: async token => {
        refused.push(token);
        return await Promise.resolve(ok('token-2'));
      },
    },
    onVersionGone: canRepeat => {
      gone.push(canRepeat);
    },
    classify,
    ...change,
  });
  const send = async (request: HttpRequest) =>
    await clock.run(client.text(request, classify));
  return { clock, client, send, vendor, times, events, refused, gone, logger };
}

const failure = (code: string, more: object = {}): object => ({
  ok: false,
  error: { code, ...more },
});

const noToken = async () =>
  await Promise.resolve(err(createError('auth_required')));

describe('what the HTTP client sends', () => {
  it('sends the query, the headers and the token', async () => {
    const { send, vendor } = setup([
      { body: 'hello', headers: { 'X-Id': '7' } },
    ]);
    const result = await send({
      ...READ,
      query: { where: 'a = "b+c"', page: '2' },
      headers: { 'X-Company': '42' },
    });
    expect(result).toMatchObject({
      ok: true,
      value: { status: 200, bodyText: 'hello', headers: { 'x-id': '7' } },
    });
    expect(vendor.sent).toMatchObject([
      {
        method: 'GET',
        url: 'https://books.test/invoices?where=a%20%3D%20%22b%2Bc%22&page=2',
        headers: { authorization: 'Bearer token-1', 'x-company': '42' },
      },
    ]);
  });

  it.each([
    [
      { kind: 'json', value: { a: [1] } } as const,
      '{"a":[1]}',
      'application/json',
    ],
    [
      { kind: 'form', value: { grant: 'a b', x: '&' } } as const,
      'grant=a+b&x=%26',
      'application/x-www-form-urlencoded',
    ],
    [
      { kind: 'text', value: '<a/>', contentType: 'application/xml' } as const,
      '<a/>',
      'application/xml',
    ],
  ])('sends a body: %j', async (body, text, contentType) => {
    const { send, vendor } = setup([{}]);
    await send({ ...WRITE, body });
    expect(vendor.sent[0]).toMatchObject({
      body: text,
      headers: { 'content-type': contentType },
    });
  });

  it('sends a name and a password, or nothing, in place of the token', async () => {
    const { send, vendor } = setup([{}]);
    await send({
      ...READ,
      auth: { kind: 'basic', user: 'me', password: 's:1' },
    });
    await send({ ...READ, auth: 'none' });
    expect(vendor.sent[0]?.headers['authorization']).toBe('Basic bWU6czox');
    expect(vendor.sent[1]?.headers).not.toHaveProperty('authorization');
  });
});

describe('when the HTTP client tries again', () => {
  it('waits longer each time and gives up after four tries', async () => {
    const { send, times, events } = setup([{ status: 503 }]);
    expect(await send(READ)).toMatchObject(
      failure('unavailable', { operation: 'invoice.list', retryable: true }),
    );
    expect(times).toEqual([0, 250, 750, 1750]);
    expect(events.map(event => event.attempt)).toEqual([1, 2, 3, 4]);
  });

  it('waits as long as the vendor says, and returns what came then', async () => {
    const { send, times, events } = setup([{ status: 429 }, { body: 'in' }]);
    expect(await send(READ)).toMatchObject({
      ok: true,
      value: { bodyText: 'in' },
    });
    expect(times).toEqual([0, 7000]);
    expect(events).toEqual([
      {
        operation: 'invoice.list',
        outcome: 'rate_limited',
        attempt: 1,
        durationMs: 0,
      },
      { operation: 'invoice.list', outcome: 'ok', attempt: 2, durationMs: 0 },
    ]);
  });

  it('does not wait for an hour, but says how long it is', async () => {
    const { send, times } = setup([{ status: 430 }]);
    expect(await send(READ)).toMatchObject(
      failure('quota_exhausted', { retryAfterMs: 3_600_000 }),
    );
    expect(times).toEqual([0]);
  });

  it.each<[Answer, string]>([
    [{ status: 503 }, 'unavailable'],
    ['no_network', 'unavailable'],
    ['silence', 'timeout'],
  ])('never repeats a write that is not safe: %j', async (answer, code) => {
    const { send, times } = setup([answer]);
    expect(await send(WRITE)).toMatchObject(failure(code));
    expect(times).toEqual([0]);
  });

  it('tries again after no network and after no answer', async () => {
    const { send, times, events } = setup(['no_network', 'silence', {}]);
    expect(await send({ ...READ, timeoutMs: 1000 })).toMatchObject({
      ok: true,
    });
    expect(times).toEqual([0, 250, 1750]);
    expect(events.map(event => event.outcome)).toEqual([
      'unavailable',
      'timeout',
      'ok',
    ]);
  });

  it.each([
    ['the host sets', {}, [0, 1250]],
    ['the request sets in place of that', { timeoutMs: 2000 }, [0, 2250]],
  ])('waits as long as %s', async (_who, own, waited) => {
    const { send, times } = setup(['silence', {}], { timeoutMs: 1000 });
    expect(await send({ ...READ, ...own })).toMatchObject({ ok: true });
    expect(times).toEqual(waited);
  });

  it('counts the wait for the limiter in the timeout', async () => {
    const clock = new FakeClock();
    const limiter = createMemoryLimiter(clock);
    const limits = [
      { key: 'a', rule: { kind: 'concurrency', scope: 'app', limit: 1 } },
    ] as const;
    await limiter.acquire(limits, new AbortController().signal);
    const { client, vendor } = setup([{}], { clock, limiter, limits });
    expect(await clock.run(client.text(WRITE, classify))).toMatchObject(
      failure('timeout'),
    );
    expect(vendor.sent).toEqual([]);
  });

  it('stops when the caller aborts, also between two tries', async () => {
    const stop = new AbortController();
    const { clock, client, times, events } = setup([{ status: 429 }], {
      signal: stop.signal,
    });
    const result = client.text(READ, classify);
    await clock.advance(3000);
    stop.abort();
    expect(await result).toMatchObject(failure('aborted'));
    expect(times).toEqual([0]);
    expect(events).toHaveLength(1);
  });

  it('leaves no timer running and no place in the limiter taken', async () => {
    const limits = [
      { key: 'a', rule: { kind: 'concurrency', scope: 'app', limit: 1 } },
    ] as const;
    const { clock, send } = setup(['no_network', {}], { limits });
    expect(await send(READ)).toMatchObject({ ok: true });
    expect(await send(READ)).toMatchObject({ ok: true });
    expect(clock.sleeping).toBe(0);
  });
});

describe('what the HTTP client does when it cannot finish a request', () => {
  it('stops a request that is on its way when the caller aborts', async () => {
    const stop = new AbortController();
    const { clock, client, times } = setup(['silence'], {
      signal: stop.signal,
    });
    const result = client.text(READ, classify);
    await clock.advance(1000);
    expect(times).toEqual([0]);
    stop.abort();
    expect(await result).toMatchObject(failure('aborted'));
    expect(times).toEqual([0]);
  });

  it('does not hide an address that is not one behind a network failure', async () => {
    const { client, vendor } = setup([{}]);
    await expect(
      client.text({ ...READ, url: 'not an address' }, classify),
    ).rejects.toThrow(TypeError);
    expect(vendor.sent).toEqual([]);
  });
});

describe('what the HTTP client does about the token', () => {
  it('gets a new token once after a 401, for a write too', async () => {
    const { send, vendor, refused } = setup([{ status: 401 }, {}]);
    expect(await send(WRITE)).toMatchObject({ ok: true });
    expect(refused).toEqual(['token-1']);
    expect(vendor.sent.map(one => one.headers['authorization'])).toEqual([
      'Bearer token-1',
      'Bearer token-2',
    ]);
  });

  it('gives up when the new token is refused too', async () => {
    const { send, times, refused } = setup([{ status: 401 }]);
    expect(await send(READ)).toMatchObject(failure('auth_required'));
    expect(times).toHaveLength(2);
    expect(refused).toHaveLength(1);
  });

  it('does not ask for a new token for a request that sent none', async () => {
    const { send, refused } = setup([{ status: 401 }]);
    expect(await send({ ...READ, auth: 'none' })).toMatchObject(
      failure('auth_required'),
    );
    expect(refused).toEqual([]);
  });

  it('sends nothing when there is no token', async () => {
    const { send, vendor } = setup([{}], {
      tokens: { current: noToken, replace: noToken },
    });
    expect(await send(READ)).toMatchObject(
      failure('auth_required', { operation: 'invoice.list' }),
    );
    expect(vendor.sent).toEqual([]);
  });
});

describe('what the HTTP client makes of an answer', () => {
  it('names the fields and the reason, and keeps the code of the vendor for the log', async () => {
    const { send, logger } = setup([{ status: 422 }]);
    const result = await send(WRITE);
    expect(result).toMatchObject(
      failure('rejected', {
        reason: 'other',
        issues: [
          {
            path: 'lines.0.accountId',
            message: 'The accounting system refused this value.',
          },
        ],
      }),
    );
    expect(JSON.stringify(result)).not.toContain('E9');
    expect(logger.entries).toEqual([
      {
        level: 'debug',
        event: 'request_answered',
        fields: {
          operation: 'invoice.create',
          attempt: 1,
          outcome: 'rejected',
          status: 422,
          vendorCode: 'E9',
        },
      },
    ]);
  });

  it('hands on the reason and the delay that the connector found', async () => {
    const { send } = setup([{ status: 423 }]);
    expect(await send(WRITE)).toMatchObject(
      failure('rejected', { reason: 'period_closed', retryAfterMs: 5 }),
    );
  });

  it('reports a version that is gone, and whether the call can be repeated', async () => {
    const { send, gone } = setup([{ status: 410 }, {}, { status: 410 }]);
    expect(await send(READ)).toMatchObject(failure('unavailable'));
    await send(WRITE);
    // A write has gone out by now, so the whole call must not be repeated.
    await send(READ);
    expect(gone).toEqual([true, false]);
  });

  it('classifies with its own classifier unless the request brings one', async () => {
    const { clock, client } = setup([{ status: 503 }]);
    const total = z.object({ total: z.int() });
    expect(await clock.run(client.text(READ))).toMatchObject(
      failure('unavailable'),
    );
    expect(await clock.run(client.text(READ, instead))).toMatchObject(
      failure('not_found'),
    );
    expect(await clock.run(client.json(READ, total, instead))).toMatchObject(
      failure('not_found'),
    );
  });

  it('reads JSON through the schema', async () => {
    const { clock, client, logger } = setup([
      { body: { total: 5 } },
      { body: { total: 'five' } },
      { body: '<html>' },
      { status: 401 },
    ]);
    const read = async () =>
      await clock.run(
        client.json(READ, z.object({ total: z.int() }), classify),
      );
    expect(await read()).toMatchObject({
      ok: true,
      value: { value: { total: 5 }, response: { status: 200 } },
    });
    expect(await read()).toMatchObject(failure('response_invalid'));
    expect(await read()).toMatchObject(failure('response_invalid'));
    expect(await read()).toMatchObject(failure('auth_required'));
    expect(
      logger.entries.filter(entry => entry.event === 'response_invalid'),
    ).toMatchObject([
      { level: 'debug', fields: { paths: 'total' } },
      { level: 'debug', fields: { paths: '' } },
    ]);
  });

  it('goes on when the metrics of the host fail, and logs it', async () => {
    const { send, logger } = setup([{}], {
      onRequest: async () => {
        await Promise.reject(new Error('metrics are down'));
      },
    });
    expect(await send(READ)).toMatchObject({ ok: true });
    const failed = logger.entries.find(entry => entry.level === 'error');
    expect(failed?.event).toBe('on_request_failed');
    expect(failed?.fields['error']).toContain('metrics are down');
  });
});
