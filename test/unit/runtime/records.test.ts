import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import type { Adapter } from '../../../src/contract/connector';
import type { CallContext } from '../../../src/contract/context';
import type { HandlerOf, LedgerHandler } from '../../../src/contract/handlers';
import { Contact } from '../../../src/model/contacts';
import { createError } from '../../../src/model/errors';
import { LedgerLine } from '../../../src/model/journals';
import type {
  Capabilities,
  ObjectCapabilities,
} from '../../../src/model/operations';
import { CurrencyCode } from '../../../src/model/primitives';
import { err, ok } from '../../../src/model/result';
import type { Result } from '../../../src/model/result';
import type { Call, Caller } from '../../../src/runtime/call';
import { capabilitiesOf } from '../../../src/runtime/capabilities';
import { createLedger, createRecords } from '../../../src/runtime/records';
import { resolveServices } from '../../../src/runtime/services';
import { FakeClock } from '../../../src/testkit/clock';
import { mockLogger } from '../../../src/testkit/logger';
import { fakeAdapter } from './fake-connector';

const NEW = { name: 'Ada', isCustomer: true, isVendor: false, addresses: [] };
const ADA = Contact.parse({ id: 'c1', status: 'active', ...NEW });
const LINE = LedgerLine.parse({
  id: 'l1',
  sourceType: 'invoice',
  date: '2026-01-01',
  accountId: 'a1',
  side: 'debit',
  amount: 100,
  currency: 'USD',
  homeAmount: 100,
  tracking: [],
});
const FIELD = { read: true, create: 'optional', update: 'optional' } as const;
const ENTRY: Omit<ObjectCapabilities, 'operations'> = {
  fields: {
    name: FIELD,
    isCustomer: FIELD,
    isVendor: FIELD,
    currency: FIELD,
  },
  createModes: [],
  modifiedSince: 'reliable',
  deletedWithinDays: 30,
  optimisticConcurrency: true,
};
const QUERY = { from: '2026-01-01', to: '2026-01-31' };

// What plain JavaScript can pass or give, where the compiler stops TypeScript.
const asContact = z.custom<Contact>(() => true);
const asText = z.custom<string>(() => true);

const NO_CONTEXT = z.custom<CallContext>(() => true).parse({});
const giveAda = async () => await Promise.resolve(ok(ADA));
const giveNone = async () => await Promise.resolve(ok({ items: [] }));
const readHome = async () =>
  await Promise.resolve(ok(CurrencyCode.parse('USD')));

interface Parts {
  readonly handler?: HandlerOf<'contact'>;
  readonly ledger?: LedgerHandler;
  readonly entry?: Partial<ObjectCapabilities>;
  readonly can?: Partial<Capabilities>;
  /** An older adapter that a cursor leads to. */
  readonly served?: Adapter;
  readonly home?: () => Promise<Result<CurrencyCode>>;
}

/** The operations over a mock of the caller, which goes straight to the adapter. */
function setup({
  handler,
  ledger,
  entry,
  can,
  home = readHome,
  served,
}: Parts) {
  const operations: string[] = [];
  const signals: (AbortSignal | undefined)[] = [];
  const logger = mockLogger();
  const objects = { contact: { ...ENTRY, ...entry }, ledger_line: ENTRY };
  const adapter: Adapter = fakeAdapter({
    capabilities: { ...fakeAdapter().capabilities, ...can, objects },
    objects: handler === undefined ? {} : { contact: handler },
    ...(ledger === undefined ? {} : { ledger }),
  });
  const capabilities = capabilitiesOf(adapter);
  const caller: Caller = {
    capabilities,
    services: resolveServices({ logger, clock: new FakeClock() }),
    run: async <T>(call: Call<T>) => {
      operations.push(call.operation);
      signals.push(call.signal);
      const planned = call.plan(capabilities);
      if (!planned.ok) {
        return planned;
      }
      const { cursor } = planned.value;
      return await planned.value.work({
        ctx: NO_CONTEXT,
        adapter: served ?? adapter,
        wrap: text => `wrapped:${text}`,
        ...(cursor === undefined
          ? {}
          : { cursor: cursor.replace('wrapped:', '') }),
      });
    },
  };
  return {
    operations,
    signals,
    logger,
    contacts: createRecords(caller, 'contact', home),
    ledgerLines: createLedger(caller),
  };
}

/** A handler that does everything, and what it was called with. */
function recorder() {
  const calls: (readonly [string, ...object[]])[] = [];
  const give = async <T>(
    value: T,
    name: string,
    ...input: readonly object[]
  ) => {
    calls.push([name, ...input]);
    return await Promise.resolve(ok(value));
  };
  const handler: HandlerOf<'contact'> = {
    list: async (_, query) =>
      await give(
        query.cursor === undefined
          ? { items: [ADA], nextCursor: 'p2' }
          : { items: [] },
        'list',
        query,
      ),
    get: async (_, id) => await give(ADA, 'get', { id }),
    create: async (_, input) => await give(ADA, 'create', input),
    update: async (_, id, changes, options) =>
      await give(ADA, 'update', { id }, changes, options),
    void: async (_, id, options) => await give(ADA, 'void', { id }, options),
    delete: async (_, id, options) =>
      await give(undefined, 'delete', { id }, options),
    listDeleted: async (_, query) =>
      await give({ items: [{ id: ADA.id }] }, 'listDeleted', query),
  };
  return { calls, handler };
}

async function collect<T>(items: AsyncIterable<T>): Promise<readonly T[]> {
  const found: T[] = [];
  for await (const item of items) {
    found.push(item);
  }
  return found;
}

const badPaths = (code: string, ...paths: readonly string[]) => ({
  ok: false,
  error: { code, issues: paths.map(path => ({ path })) },
});

describe('records', () => {
  test('each operation reaches its handler with what it was given', async () => {
    const { calls, handler } = recorder();
    const { contacts, operations } = setup({ handler });
    const options = { expectedVersion: '1' };
    const since = '2025-12-31T00:00:00Z';

    expect(await contacts.list({ pageSize: 5 })).toStrictEqual(
      ok({ items: [ADA], nextCursor: 'wrapped:p2' }),
    );
    expect(await contacts.get('c1')).toStrictEqual(ok(ADA));
    expect(await contacts.create(NEW)).toStrictEqual(ok(ADA));
    expect(await contacts.update('c1', { name: 'B' }, options)).toStrictEqual(
      ok(ADA),
    );
    expect(await contacts.void('c1')).toStrictEqual(ok(ADA));
    expect(await contacts.delete('c1', options)).toStrictEqual(ok(undefined));
    expect(await contacts.listDeleted({ since })).toStrictEqual(
      ok({ items: [{ id: 'c1' }] }),
    );
    expect(calls).toStrictEqual([
      ['list', { pageSize: 5 }],
      ['get', { id: 'c1' }],
      ['create', NEW],
      ['update', { id: 'c1' }, { name: 'B' }, options],
      ['void', { id: 'c1' }, {}],
      ['delete', { id: 'c1' }, options],
      ['listDeleted', { since }],
    ]);
    expect(operations).toStrictEqual([
      'contact.list',
      'contact.get',
      'contact.create',
      'contact.update',
      'contact.void',
      'contact.delete',
      'contact.list_deleted',
    ]);
  });

  test('each operation gives its call the signal of the host, and the handler only the rest', async () => {
    const { calls, handler } = recorder();
    const { contacts, signals } = setup({ handler });
    const { signal } = new AbortController();
    const since = '2025-12-31T00:00:00Z';
    const options = { expectedVersion: '1', signal };
    await contacts.list({}, { signal });
    await collect(contacts.all({}, { signal }));
    await contacts.get('c1', { signal });
    await contacts.create(NEW, { signal });
    await contacts.update('c1', { name: 'B' }, options);
    await contacts.void('c1', { signal });
    await contacts.delete('c1', options);
    await contacts.listDeleted({ since }, { signal });
    expect(signals.every(one => one === signal)).toBe(true);
    expect([signals.length, calls.at(-2)?.at(-1)]).toStrictEqual([
      9,
      { expectedVersion: '1' },
    ]);
  });

  test('all gives every page, and the handler gets its own cursor back', async () => {
    const { calls, handler } = recorder();
    const { contacts } = setup({ handler });
    expect(await collect(contacts.all({ pageSize: 1 }))).toStrictEqual([
      ok(ADA),
    ]);
    expect(await collect(contacts.all())).toStrictEqual([ok(ADA)]);
    expect(calls.slice(0, 2)).toStrictEqual([
      ['list', { pageSize: 1 }],
      ['list', { pageSize: 1, cursor: 'p2' }],
    ]);
  });

  test('what the connection cannot do comes before what is wrong', async () => {
    const unsupported = err(createError('unsupported'));
    const { contacts: none } = setup({ handler: {} });
    expect(await none.get('')).toStrictEqual(unsupported);
    const { contacts } = setup({ handler: { get: giveAda } });
    expect(await contacts.get('c1')).toStrictEqual(ok(ADA));
    expect(await contacts.delete('')).toStrictEqual(unsupported);
  });

  test('wrong input is refused with its path', async () => {
    const { calls, handler } = recorder();
    const { contacts } = setup({ handler });
    const code = 'validation_failed';
    const options = { expectedVersion: '' };
    expect(await contacts.list({ pageSize: 0 })).toMatchObject(
      badPaths(code, 'pageSize'),
    );
    expect(await contacts.get('')).toMatchObject(badPaths(code, 'id'));
    expect(await contacts.create({ ...NEW, name: '' })).toMatchObject(
      badPaths(code, 'name'),
    );
    expect(await contacts.update('', { name: '' })).toMatchObject(
      badPaths(code, 'id'),
    );
    expect(await contacts.update('c1', { name: '' })).toMatchObject(
      badPaths(code, 'name'),
    );
    expect(await contacts.delete('c1', options)).toMatchObject(
      badPaths(code, 'expectedVersion'),
    );
    expect(
      await contacts.listDeleted({ since: asText.parse(undefined) }),
    ).toMatchObject(badPaths(code, 'since'));
    expect(calls).toStrictEqual([]);
  });

  test('what is outside the capabilities is refused with its path', async () => {
    const { calls, handler } = recorder();
    const { contacts } = setup({
      handler,
      entry: { optimisticConcurrency: false, modifiedSince: 'none' },
      can: { contactRoles: 'separate' },
    });
    const code = 'unsupported';
    const options = { expectedVersion: '1' };
    const since = '2025-01-01T00:00:00Z';
    const both = { ...NEW, isVendor: true, email: 'a' };
    expect(await contacts.list({ modifiedSince: since })).toMatchObject(
      badPaths(code, 'modifiedSince'),
    );
    expect(await contacts.create(both)).toMatchObject(
      badPaths(code, 'email', 'isCustomer', 'isVendor'),
    );
    expect(await contacts.update('c1', { email: 'a' }, options)).toMatchObject(
      badPaths(code, 'email', 'expectedVersion'),
    );
    expect(await contacts.void('c1', options)).toMatchObject(
      badPaths(code, 'expectedVersion'),
    );
    expect(await contacts.listDeleted({ since })).toMatchObject(
      badPaths(code, 'since'),
    );
    expect(calls).toStrictEqual([]);
  });

  test('only the home currency is written where there is no other', async () => {
    const { calls, handler } = recorder();
    const can = { currencies: 'home_only' } as const;
    const { contacts } = setup({ handler, can });
    const euro = { currency: 'EUR' };
    const refused = badPaths('unsupported', 'currency');
    expect(await contacts.create({ ...NEW, ...euro })).toMatchObject(refused);
    expect(await contacts.update('c1', euro)).toMatchObject(refused);
    expect(calls).toStrictEqual([]);
    expect(await contacts.update('c1', { currency: 'USD' })).toMatchObject({
      ok: true,
    });

    const { contacts: anywhere } = setup({ handler });
    expect(await anywhere.update('c1', euro)).toMatchObject({ ok: true });

    const lost = err(createError('timeout'));
    const home = async () => await Promise.resolve(lost);
    const { contacts: others } = setup({ handler, can, home });
    expect(await others.update('c1', euro)).toStrictEqual(lost);
    expect(await others.create(NEW)).toMatchObject({ ok: true });
  });

  test('a handler that gives something else is not believed', async () => {
    const wrong = asContact.parse({ ...ADA, name: 5 });
    const { contacts, logger } = setup({
      handler: {
        get: async () => await Promise.resolve(ok(wrong)),
        list: async () => await Promise.resolve(err(createError('timeout'))),
      },
    });
    expect(await contacts.get('c1')).toStrictEqual(
      err(createError('response_invalid')),
    );
    expect(logger.entries).toMatchObject([
      { fields: { operation: 'contact.get', paths: 'name' } },
    ]);
    expect(await contacts.list()).toStrictEqual(err(createError('timeout')));
  });
});

describe('ledger lines', () => {
  test('are listed page after page', async () => {
    const queries: object[] = [];
    const { ledgerLines, operations } = setup({
      ledger: {
        list: async (_, query) => {
          queries.push(query);
          const next = query.cursor === undefined ? { nextCursor: 'p2' } : {};
          return await Promise.resolve(ok({ items: [LINE], ...next }));
        },
      },
    });
    expect(await ledgerLines.list(QUERY)).toStrictEqual(
      ok({ items: [LINE], nextCursor: 'wrapped:p2' }),
    );
    expect(await collect(ledgerLines.all(QUERY))).toHaveLength(2);
    expect(queries[2]).toStrictEqual({ ...QUERY, cursor: 'p2' });
    expect(operations[0]).toBe('ledger_line.list');
    expect(await ledgerLines.list({ ...QUERY, from: '' })).toMatchObject(
      badPaths('validation_failed', 'from'),
    );
  });

  test('a page of an older version that cannot go on is not supported', async () => {
    const { ledgerLines } = setup({
      ledger: { list: giveNone },
      served: fakeAdapter(),
    });
    expect(await ledgerLines.list(QUERY)).toStrictEqual(
      err(createError('unsupported')),
    );
  });

  test('give their calls the signal of the host', async () => {
    const { ledgerLines, signals } = setup({
      ledger: { list: async () => await Promise.resolve(ok({ items: [] })) },
    });
    const { signal } = new AbortController();
    await ledgerLines.list(QUERY, { signal });
    await collect(ledgerLines.all(QUERY, { signal }));
    expect(signals).toStrictEqual([signal, signal]);
  });

  test('are not supported without a handler', async () => {
    expect(await setup({}).ledgerLines.list(QUERY)).toStrictEqual(
      err(createError('unsupported')),
    );
  });
});
