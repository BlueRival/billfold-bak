import { beforeAll, expect, test } from 'vitest';
import { createError } from '../../src/model/errors';
import { CurrencyCode } from '../../src/model/primitives';
import { err, ok } from '../../src/model/result';
import { allocatedOnCreate, fullBooks } from '../fake/connectors';
import {
  faultsOf,
  records,
  map,
  say,
  failed,
  untimed,
  warmUp,
} from '../fake/breaks';
import type { Break } from '../fake/breaks';

beforeAll(warmUp);

const inUse = err(createError('rejected', { reason: 'record_in_use' }));

// Each break makes the books wrong in one way. The suite must find it.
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
    'an archive that does nothing',
    ({ accounts }) => ({
      accounts: records(accounts, {
        update: async (id, { status: _status, ...changes }, options) =>
          await accounts.update(id, changes, options),
      }),
    }),
    'account.archive.status: The status must be archived.',
  ],
  [
    'a record that cannot be archived',
    ({ contacts }) => ({
      contacts: records(contacts, {
        update: async (id, changes, options) =>
          changes.status === undefined
            ? await contacts.update(id, changes, options)
            : await failed(),
      }),
    }),
    'contact.archive: It must work, and it gives unavailable.',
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
    'changes that cannot be checked',
    say('item', ({ operations }) => ({
      operations: operations.filter(one => one !== 'create'),
    })),
    'item.delete: It cannot be checked, because nothing can be created.',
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
    'a refusal to change a record that is not in use',
    ({ items }) => ({
      items: records(items, {
        update: async () => await Promise.resolve(inUse),
      }),
    }),
    'item.update: It must work, and it gives rejected.',
  ],
  [
    'a type of which no record can be changed',
    ({ creditNotes }) => ({
      creditNotes: records(creditNotes, {
        update: async () => await Promise.resolve(inUse),
      }),
    }),
    'credit_note.update: Every record was refused as in use, so no update was checked.',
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
    'deleted records without a time',
    ({ items }) => ({
      items: records(items, {
        create: async input => map(await items.create(input), untimed),
      }),
    }),
    'item.list_deleted: The records have no time to list the deleted ones by.',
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
])('finds %s', async (_, change, fault) => {
  const faults = await faultsOf(fullBooks, change);
  expect(
    faults.filter(one => one.startsWith(fault)),
    faults.join('\n'),
  ).not.toEqual([]);
});

test('takes a refusal to archive a record in use as a right answer', async () => {
  const faults = await faultsOf(fullBooks, ({ contacts }) => ({
    contacts: records(contacts, {
      update: async (id, changes, options) =>
        changes.status === undefined
          ? await contacts.update(id, changes, options)
          : await Promise.resolve(inUse),
    }),
  }));
  expect(faults).toEqual([]);
});

test('takes a refusal to change a record that has been used as a right answer', async () => {
  // A system that locks a credit once it is used, and so lets its allocations be written only on create.
  const faults = await faultsOf(allocatedOnCreate, books => ({
    creditNotes: records(books.creditNotes, {
      update: async (id, changes, options) => {
        const there = await books.creditNotes.get(id);
        return there.ok && there.value.allocations.length > 0
          ? inUse
          : await books.creditNotes.update(id, changes, options);
      },
    }),
  }));
  expect(faults).toEqual([]);
});

test('voids a credit that nothing uses, so a system that locks used credits passes', async () => {
  // A system that refuses to void a credit once it is allocated to a document.
  const faults = await faultsOf(fullBooks, books => ({
    creditNotes: records(books.creditNotes, {
      void: async (id, options) => {
        const there = await books.creditNotes.get(id);
        return there.ok && there.value.allocations.length > 0
          ? inUse
          : await books.creditNotes.void(id, options);
      },
    }),
    vendorCredits: records(books.vendorCredits, {
      void: async (id, options) => {
        const there = await books.vendorCredits.get(id);
        return there.ok && there.value.allocations.length > 0
          ? inUse
          : await books.vendorCredits.void(id, options);
      },
    }),
  }));
  expect(faults).toEqual([]);
});
