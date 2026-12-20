// The swap test (.agents/connector-contract.md section 10.2): one host's code, run twice with
// nothing changed but the connector and its options. The host signs in, connects, and uses the
// handle. It learns what it may do only from capabilities(), and never asks which system it has.

import { expect, test } from 'vitest';
import type { Connection, ObjectType, Result } from '../../src/index';
import { fullBooks, smallBooks } from '../fake/connectors';
import type { FakeSystem } from '../fake/connectors';

type Lister = () => Promise<Result<object>>;

const listers = (
  books: Connection,
): readonly (readonly [ObjectType, Lister])[] => [
  ['account', async () => await books.accounts.list()],
  ['contact', async () => await books.contacts.list()],
  ['item', async () => await books.items.list()],
  ['invoice', async () => await books.invoices.list()],
  ['bill', async () => await books.bills.list()],
];

// Lists each kind of record. Each listed one answers, and each one not listed is unsupported.
async function listsAsListed(books: Connection): Promise<boolean> {
  const { objects } = books.capabilities();
  const answers = await Promise.all(
    listers(books).map(async ([type, list]) => {
      const listed = objects[type]?.operations.includes('list') ?? false;
      const answer = await list();
      return listed
        ? answer.ok
        : !answer.ok && answer.error.code === 'unsupported';
    }),
  );
  return answers.every(Boolean);
}

// Adds a customer when contacts can be created, and reads it back by the id it was given.
async function keepsACustomer(books: Connection): Promise<boolean> {
  const can = books.capabilities().objects.contact?.operations ?? [];
  if (!can.includes('create') || !can.includes('get')) {
    return true;
  }
  const made = await books.contacts.create({
    name: 'Ada',
    isCustomer: true,
    isVendor: false,
    addresses: [],
  });
  if (!made.ok) {
    return false;
  }
  const read = await books.contacts.get(made.value.id);
  return read.ok && read.value.name === 'Ada';
}

async function host({ clock, host: saved }: FakeSystem) {
  const books = await clock.run(saved.open());
  const company = await clock.run(books.company.get());
  return {
    company: company.ok,
    lists: await clock.run(listsAsListed(books)),
    customer: await clock.run(keepsACustomer(books)),
  };
}

test.each([
  ['full', fullBooks],
  ['small', smallBooks],
])(
  'the same host code works with either connector: %s',
  async (_name, make) => {
    expect(await host(make())).toEqual({
      company: true,
      lists: true,
      customer: true,
    });
  },
);
