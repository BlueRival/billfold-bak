import { expect, test } from 'vitest';
import type { RecordType } from '../../src/model/objects';
import { createError } from '../../src/model/errors';
import { CurrencyCode } from '../../src/model/primitives';
import type { Capabilities } from '../../src/model/operations';
import { err, ok } from '../../src/model/result';
import type { Result } from '../../src/model/result';
import type { Connection } from '../../src/runtime/connection';
import type { Records } from '../../src/runtime/records';
import { runClientSuite } from '../../src/testkit/client/suite';
import { fullBooks, smallBooks } from '../fake/connectors';

type Break = (books: Connection) => Partial<Connection>;

/** Runs the suite with books that are changed first. Each fault is one line of text. */
async function faultsOf(
  make: typeof fullBooks,
  change: Break = () => ({}),
): Promise<readonly string[]> {
  const { clock, host } = make();
  const open = async (): Promise<Connection> => {
    const books = await host.open();
    return { ...books, ...change(books) };
  };
  const issues = await clock.run(runClientSuite({ open }));
  return issues.map(({ path, message }) => `${path}: ${message}`);
}

/** The records of one type, where some of the operations do something else. */
const records = <K extends RecordType>(
  part: Records<K>,
  change: Partial<Records<K>>,
): Records<K> => ({
  list: async query => await part.list(query),
  all: query => part.all(query),
  get: async id => await part.get(id),
  create: async input => await part.create(input),
  update: async (id, changes, options) =>
    await part.update(id, changes, options),
  void: async (id, options) => await part.void(id, options),
  delete: async (id, options) => await part.delete(id, options),
  listDeleted: async query => await part.listDeleted(query),
  ...change,
});

const map = <T>(answer: Result<T>, to: (value: T) => T): Result<T> =>
  answer.ok ? ok(to(answer.value)) : answer;

/** Changes what the books say of one type of record. The books stay as they are. */
const say =
  (
    type: RecordType,
    change: (
      table: NonNullable<Capabilities['objects'][RecordType]>,
    ) => Partial<NonNullable<Capabilities['objects'][RecordType]>>,
  ): Break =>
  books => {
    const told = books.capabilities();
    const table = told.objects[type];
    const objects =
      table === undefined
        ? told.objects
        : { ...told.objects, [type]: { ...table, ...change(table) } };
    return { capabilities: () => ({ ...told, objects }) };
  };

/** An answer to a call that went wrong. */
const failed = async () =>
  await Promise.resolve(err(createError('unavailable')));

/** A list that ends with an error before its first record. */
async function* brokenList(): AsyncGenerator<Result<never>, void, undefined> {
  yield await Promise.resolve(err(createError('timeout')));
}

const untimed = <T extends { createdAt?: string; updatedAt?: string }>({
  createdAt: _createdAt,
  updatedAt: _updatedAt,
  ...record
}: T) => record;

test.each([
  ['everything', fullBooks],
  ['very little', smallBooks],
])('a connector that can do %s has no faults', async (_, make) => {
  expect(await faultsOf(make)).toEqual([]);
});

const general = <T extends { appliesTo?: readonly string[] }>({
  appliesTo: _appliesTo,
  ...rate
}: T) => rate;

test('tax rates that do not say what they are for are used for both', async () => {
  const faults = await faultsOf(fullBooks, ({ taxRates }) => ({
    taxRates: records(taxRates, {
      all: async function* all(query) {
        for await (const rate of taxRates.all(query)) {
          yield map(rate, general);
        }
      },
      get: async id => map(await taxRates.get(id), general),
    }),
  }));
  expect(faults).toEqual([]);
});

test.each<readonly [string, Break, string]>([
  [
    'a field that is lost when it is written',
    ({ invoices }) => ({
      invoices: records(invoices, {
        create: async input =>
          map(await invoices.create(input), one => ({ ...one, memo: '' })),
      }),
    }),
    'invoice.create.memo: It was written as "Memo 1-',
  ],
  [
    'a record that reads back in another way',
    ({ contacts }) => ({
      contacts: records(contacts, {
        get: async id =>
          map(await contacts.get(id), one => ({ ...one, phone: '1' })),
      }),
    }),
    'contact.get.phone: It was written as',
  ],
  [
    'an update that does nothing',
    ({ contacts }) => ({
      contacts: records(contacts, {
        update: async id => await contacts.get(id),
      }),
    }),
    'contact.update.taxNumber: It was written as',
  ],
  [
    'a draft that is not posted by an update',
    ({ bills }) => ({
      bills: records(bills, {
        update: async (id, { post: _post, ...changes }, options) =>
          await bills.update(id, changes, options),
      }),
    }),
    'bill.update.status: It was written as posted and its status is draft.',
  ],
  [
    'an old version that is not refused',
    ({ items }) => ({
      items: records(items, {
        update: async (id, changes) => await items.update(id, changes),
      }),
    }),
    'item.update.expectedVersion: It must give conflict, and it works.',
  ],
  [
    'a void that does nothing',
    ({ payments }) => ({
      payments: records(payments, {
        void: async id => await payments.get(id),
      }),
    }),
    'payment.void.status: The status must be void.',
  ],
  [
    'a delete that does nothing',
    ({ items }) => ({
      items: records(items, {
        delete: async () => await Promise.resolve(ok(undefined)),
      }),
    }),
    'item.delete: It must give not_found, and it works.',
  ],
  [
    'a deleted record that is not listed as one',
    ({ items }) => ({
      items: records(items, {
        listDeleted: async () => await Promise.resolve(ok({ items: [] })),
      }),
    }),
    'item.list_deleted: A record that was deleted is not listed.',
  ],
  [
    'a list that has only its first record',
    ({ items }) => ({
      items: records(items, {
        all: async function* all(query) {
          for await (const item of items.all(query)) {
            yield item;
            return;
          }
        },
      }),
    }),
    'item.list: A record that is in the books is missing.',
  ],
  [
    'a list that has archived records too',
    ({ accounts }) => ({
      accounts: records(accounts, {
        all: query => accounts.all({ ...query, includeArchived: true }),
      }),
    }),
    'account.list: An archived record is listed without being asked for.',
  ],
  [
    'a list that starts again on each page',
    ({ items }) => ({
      items: records(items, {
        list: async () => await items.list({ pageSize: 1 }),
      }),
    }),
    'item.list.cursor: The second page has a record of the first page.',
  ],
  [
    'a list that ignores the time of the last change',
    ({ items }) => ({
      items: records(items, { all: () => items.all() }),
    }),
    'item.list.modifiedSince: A record that was not changed since is listed.',
  ],
  [
    'a list that forgets the latest change',
    ({ items }) => ({
      items: records(items, {
        all: query =>
          items.all(
            query?.modifiedSince === undefined
              ? query
              : { modifiedSince: '2030-01-01T00:00:00Z' },
          ),
      }),
    }),
    'item.list.modifiedSince: A record that was changed at that time is missing.',
  ],
  [
    'a ledger that ignores the accounts',
    ({ ledgerLines }) => ({
      ledgerLines: {
        ...ledgerLines,
        all: ({ from, to }) => ledgerLines.all({ from, to }),
      },
    }),
    'ledger_line.list.accountIds: The lines are not those of the account.',
  ],
  [
    'a ledger that has nothing',
    ({ ledgerLines }) => ({
      ledgerLines: {
        ...ledgerLines,
        all: () => ledgerLines.all({ from: '2001-01-01', to: '2001-01-01' }),
      },
    }),
    'ledger_line.list: A journal entry is not in it as it was posted.',
  ],
  [
    'an operation that works without being listed',
    say('item', ({ operations }) => ({
      operations: operations.filter(one => one !== 'list'),
    })),
    'item.list: It must give unsupported, and it works.',
  ],
  [
    'changes that cannot be checked',
    say('item', ({ operations }) => ({
      operations: operations.filter(one => one !== 'create'),
    })),
    'item.delete: It cannot be checked, because nothing can be created.',
  ],
  [
    'a field that is written without being listed',
    say('item', ({ fields }) => ({
      fields: {
        ...fields,
        code: { read: true, create: 'unsupported', update: 'optional' },
      },
    })),
    'item.create.code: It must give unsupported for code, and it works.',
  ],
  [
    'a longer text than the one that is listed',
    say('item', ({ fields }) => ({
      fields: {
        ...fields,
        code: {
          read: true,
          create: 'optional',
          update: 'optional',
          maxLength: 9,
        },
      },
    })),
    'item.create.code: It must give unsupported for code, and it works.',
  ],
  [
    'a field that is not needed as it is listed',
    say('item', ({ fields }) => ({
      fields: {
        ...fields,
        code: { read: true, create: 'required', update: 'optional' },
      },
    })),
    'item.create.code: It must give unsupported or validation_failed for code, and it works.',
  ],
  [
    'a value that is written without being listed',
    say('item', ({ fields }) => ({
      fields: {
        ...fields,
        type: {
          read: true,
          create: 'optional',
          update: 'optional',
          values: ['service'],
        },
      },
    })),
    'item.create: It must give unsupported for type, and it works.',
  ],
  [
    'options that work without being listed',
    say('item', () => ({
      modifiedSince: 'none',
      optimisticConcurrency: false,
      deletedWithinDays: 30,
    })),
    'item.list.modifiedSince: It must give unsupported for modifiedSince, and it works.',
  ],
  [
    'a foreign currency that is written without being listed',
    books => ({
      capabilities: () => ({
        ...books.capabilities(),
        currencies: 'home_only',
      }),
    }),
    'contact.create.currency: It must give unsupported for currency, and it works.',
  ],
  [
    'a company that has nothing to put in a field',
    ({ trackingOptions }) => ({
      trackingOptions: records(trackingOptions, {
        all: () =>
          trackingOptions.all({ modifiedSince: '2030-01-01T00:00:00Z' }),
      }),
    }),
    'invoice.create.lines.tracking: It was never written. The company has nothing to put here.',
  ],
  [
    'an unknown record with another error',
    ({ items }) => ({
      items: records(items, {
        get: async id => {
          const answer = await items.get(id);
          return answer.ok ? answer : err(createError('unavailable'));
        },
      }),
    }),
    'item.get.id: It must give not_found, and it gives unavailable.',
  ],
  [
    'a list that breaks off',
    ({ items }) => ({
      items: records(items, { all: brokenList }),
    }),
    'item.list: It must work, and it gives timeout.',
  ],
  [
    'a record that cannot be read',
    ({ contacts }) => ({ contacts: records(contacts, { get: failed }) }),
    'contact.get: It must work, and it gives unavailable.',
  ],
  [
    'a record that cannot be created',
    ({ payments }) => ({ payments: records(payments, { create: failed }) }),
    'payment.create: It must work, and it gives unavailable.',
  ],
  [
    'a record that cannot be changed',
    ({ items }) => ({ items: records(items, { update: failed }) }),
    'item.update: It must work, and it gives unavailable.',
  ],
  [
    'a record that cannot be deleted',
    ({ items }) => ({ items: records(items, { delete: failed }) }),
    'item.delete: It must work, and it gives unavailable.',
  ],
  [
    'an error that names a field',
    ({ items }) => ({
      items: records(items, {
        create: async () =>
          await Promise.resolve(
            err(
              createError('rejected', {
                issues: [{ path: 'lines.0.amount', message: 'No.' }],
              }),
            ),
          ),
      }),
    }),
    'item.create: It must work, and it gives rejected for lines.amount.',
  ],
  [
    'records without a time',
    ({ items }) => ({
      items: records(items, {
        all: async function* all(query) {
          for await (const item of items.all(query)) {
            yield map(item, untimed);
          }
        },
        create: async input => map(await items.create(input), untimed),
        update: async (id, changes, options) =>
          map(await items.update(id, changes, options), untimed),
      }),
    }),
    'item.list.modifiedSince: The records have no time of their last change.',
  ],
  [
    'deleted records without a time',
    ({ items }) => ({
      items: records(items, {
        create: async input => map(await items.create(input), untimed),
      }),
    }),
    'item.list_deleted: The records have no time to list the deleted ones by.',
  ],
  [
    'reading one and listing the deleted, which work without being listed',
    say('item', ({ operations }) => ({
      operations: operations.filter(
        one => one !== 'get' && one !== 'list_deleted',
      ),
    })),
    'item.list_deleted: It must give unsupported, and it works.',
  ],
  [
    'a void and a delete that no sample can be made for',
    say('invoice', ({ fields }) => ({
      fields: {
        ...fields,
        taxMode: {
          read: true,
          create: 'required',
          update: 'optional',
          values: [],
        },
      },
    })),
    'invoice.void: It cannot be checked, because nothing can be created.',
  ],
  [
    'a home currency that has no amounts',
    ({ company }) => ({
      company: {
        get: async () =>
          map(await company.get(), one => ({
            ...one,
            homeCurrency: CurrencyCode.parse('XXX'),
          })),
      },
    }),
    'credit_note.create.allocations: It was never written.',
  ],
  [
    'a company that cannot be read',
    () => ({
      company: {
        get: async () => await Promise.resolve(err(createError('timeout'))),
      },
    }),
    'company.get: It must work, and it gives timeout.',
  ],
])('finds %s', async (_, change, fault) => {
  const faults = await faultsOf(fullBooks, change);
  expect(
    faults.filter(one => one.startsWith(fault)),
    faults.join('\n'),
  ).not.toEqual([]);
});
