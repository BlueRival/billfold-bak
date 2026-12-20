import { describe, expect, it } from 'vitest';
import { Account } from '../../../src/model/accounts';
import {
  Capabilities,
  LedgerQuery,
  ListQuery,
  UpdateOptions,
  page,
} from '../../../src/model/operations';

describe('ListQuery', () => {
  it.each([
    ['nothing', {}],
    ['the smallest page', { pageSize: 1 }],
    ['the largest page', { pageSize: 1000 }],
  ])('accepts %s', (_what, query) => {
    expect(ListQuery.parse(query)).toEqual(query);
  });

  it.each([
    ['an empty page', { pageSize: 0 }],
    ['a page that is too large', { pageSize: 1001 }],
    ['an empty cursor', { cursor: '' }],
    ['a date in place of a moment', { modifiedSince: '2026-12-13' }],
    ['a filter that does not exist', { modifedSince: '2026-12-13T00:00:00Z' }],
  ])('refuses %s', (_what, query) => {
    expect(ListQuery.safeParse(query).success).toBe(false);
  });
});

describe('LedgerQuery and UpdateOptions', () => {
  it('needs both ends of the period', () => {
    const query = { from: '2026-01-01', to: '2026-12-31' };
    expect(LedgerQuery.parse(query)).toEqual(query);
    expect(LedgerQuery.safeParse({ from: query.from }).success).toBe(false);
  });

  it('refuses an empty version', () => {
    expect(UpdateOptions.safeParse({}).success).toBe(true);
    expect(UpdateOptions.safeParse({ expectedVersion: '' }).success).toBe(
      false,
    );
  });
});

describe('page', () => {
  it('checks each item with the schema it is given', () => {
    const account = { id: '1', status: 'active', name: 'Cash', type: 'bank' };
    const Accounts = page(Account);
    const last = { items: [account] };
    const more = { ...last, nextCursor: 'c2' };
    expect(Accounts.parse(last)).toEqual(last);
    expect(Accounts.parse(more)).toEqual(more);
    expect(Accounts.safeParse({ items: [{ id: '1' }] }).success).toBe(false);
  });
});

describe('Capabilities', () => {
  const account = {
    operations: ['list', 'get'],
    fields: { name: { read: true, create: 'required', update: 'optional' } },
    createModes: [],
    modifiedSince: 'reliable',
    optimisticConcurrency: false,
  };
  const table = {
    contactRoles: 'separate',
    currencies: 'home_only',
    objects: { account },
    reports: { trial_balance: { basis: ['accrual'], anyDay: true } },
  };

  it('names only the objects and reports that the connection has', () => {
    expect(Capabilities.parse(table)).toEqual(table);
  });

  it('refuses an object or a report that the model does not have', () => {
    const objects = { ...table, objects: { estimate: account } };
    const reports = {
      ...table,
      reports: { budget: { basis: [], anyDay: true } },
    };
    expect(Capabilities.safeParse(objects).success).toBe(false);
    expect(Capabilities.safeParse(reports).success).toBe(false);
  });

  it('survives JSON unchanged', () => {
    const text = JSON.stringify(Capabilities.parse(table));
    expect(JSON.parse(text)).toStrictEqual(table);
  });
});
