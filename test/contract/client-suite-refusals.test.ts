import { beforeAll, expect, test } from 'vitest';
import { createError } from '../../src/model/errors';
import { err } from '../../src/model/result';
import { fullBooks } from '../fake/connectors';
import { faultsOf, records, say, warmUp } from '../fake/breaks';
import type { Break } from '../fake/breaks';

beforeAll(warmUp);

// Each break makes the books wrong in one way. The suite must find it.
test.each<readonly [string, Break, string]>([
  [
    'an operation that works without being listed',
    say('item', ({ operations }) => ({
      operations: operations.filter(one => one !== 'list'),
    })),
    'item.list: It must give unsupported, and it works.',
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
    'a field that a case does not let a vendor write, which works',
    say('contact', () => ({
      cases: [
        {
          when: { isVendor: true },
          fields: {
            accountNumber: {
              read: true,
              create: 'unsupported',
              update: 'unsupported',
            },
          },
        },
      ],
    })),
    'contact.create.accountNumber: It must give unsupported for accountNumber, and it works.',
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
    'reading one and listing the deleted, which work without being listed',
    say('item', ({ operations }) => ({
      operations: operations.filter(
        one => one !== 'get' && one !== 'list_deleted',
      ),
    })),
    'item.list_deleted: It must give unsupported, and it works.',
  ],
])('finds %s', async (_, change, fault) => {
  const faults = await faultsOf(fullBooks, change);
  expect(
    faults.filter(one => one.startsWith(fault)),
    faults.join('\n'),
  ).not.toEqual([]);
});
