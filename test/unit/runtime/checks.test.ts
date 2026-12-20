import { describe, expect, test } from 'vitest';
import { Instant } from '../../../src/model/primitives';
import {
  findForeignCurrency,
  findRoleProblem,
  findTooOld,
  findUntracked,
  findUnversioned,
} from '../../../src/runtime/checks';

const instant = (text: string): Instant => Instant.parse(text);
const NOW = Date.parse('2026-03-31T00:00:00Z');
const pathsOf = (issues: readonly { readonly path: string }[]) =>
  issues.map(issue => issue.path);

describe('the roles of a contact', () => {
  test.each([
    { isCustomer: true, isVendor: true },
    { isCustomer: false, isVendor: false },
  ])('must be exactly one when they are separate: %o', contact => {
    expect(pathsOf(findRoleProblem(contact, 'separate'))).toStrictEqual([
      'isCustomer',
      'isVendor',
    ]);
    expect(findRoleProblem(contact, 'combined')).toStrictEqual([]);
  });

  test.each([
    { isCustomer: true, isVendor: false },
    { isCustomer: true },
    { name: 'Acme' },
    { isVendor: 'no' },
  ])('are left alone in %o', record => {
    expect(findRoleProblem(record, 'separate')).toStrictEqual([]);
  });
});

describe('the currency of a record', () => {
  test('must be the home currency', () => {
    expect(findForeignCurrency({ currency: 'EUR' }, 'USD')).toStrictEqual([
      {
        path: 'currency',
        message: 'This connection can write only the home currency, USD.',
      },
    ]);
    expect(findForeignCurrency({ currency: 'USD' }, 'USD')).toStrictEqual([]);
    expect(findForeignCurrency({ name: 'Acme' }, 'USD')).toStrictEqual([]);
  });
});

test('a list by time of change needs a system that keeps it', () => {
  const query = { modifiedSince: instant('2026-01-01T00:00:00Z') };
  expect(
    pathsOf(findUntracked(query, { modifiedSince: 'none' })),
  ).toStrictEqual(['modifiedSince']);
  expect(findUntracked({}, { modifiedSince: 'none' })).toStrictEqual([]);
  expect(findUntracked(query, { modifiedSince: 'best_effort' })).toStrictEqual(
    [],
  );
});

test('deleted records are listed as far back as the system goes', () => {
  const can = { deletedWithinDays: 30 };
  const limit = { since: instant('2026-03-01T00:00:00Z') };
  const older = { since: instant('2026-02-28T23:59:59Z') };
  expect(findTooOld(limit, can, NOW)).toStrictEqual([]);
  expect(findTooOld(older, {}, NOW)).toStrictEqual([]);
  expect(findTooOld(older, can, NOW)).toStrictEqual([
    {
      path: 'since',
      message: 'This connection lists deleted records of the last 30 days.',
    },
  ]);
});

test('an expected version needs a system that checks it', () => {
  const options = { expectedVersion: '7' };
  const no = { optimisticConcurrency: false };
  expect(pathsOf(findUnversioned(options, no))).toStrictEqual([
    'expectedVersion',
  ]);
  expect(findUnversioned({}, no)).toStrictEqual([]);
  expect(
    findUnversioned(options, { optimisticConcurrency: true }),
  ).toStrictEqual([]);
});
