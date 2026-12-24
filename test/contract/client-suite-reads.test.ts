import { beforeAll, expect, test } from 'vitest';
import { createError } from '../../src/model/errors';
import type { JournalEntry } from '../../src/model/journals';
import { err } from '../../src/model/result';
import { fullBooks } from '../fake/connectors';
import {
  faultsOf,
  records,
  map,
  failed,
  brokenList,
  untimed,
  warmUp,
} from '../fake/breaks';
import type { Break } from '../fake/breaks';

beforeAll(warmUp);

const untaxed = (entry: JournalEntry): JournalEntry => ({
  ...entry,
  lines: entry.lines.map(({ taxAmount: _tax, ...line }) => line),
});

// Each break makes the books wrong in one way. The suite must find it.
test.each<readonly [string, Break, string]>([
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
    'journal entries that leave out the tax of their lines',
    ({ journalEntries }) => ({
      journalEntries: records(journalEntries, {
        all: async function* all(query) {
          for await (const found of journalEntries.all(query)) {
            yield map(found, untaxed);
          }
        },
      }),
    }),
    'journal_entry.list: The debits and credits of an entry differ, with their tax.',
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
