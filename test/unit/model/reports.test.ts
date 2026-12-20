import { describe, expect, it } from 'vitest';
import { Report, ReportRequest } from '../../../src/model/reports';

const year = { from: '2026-01-01', to: '2026-12-31' };
const asOf = '2026-12-31';
const row = {
  kind: 'account',
  section: 'income',
  depth: 1,
  accountId: '4000',
  accountName: 'Sales',
  accountType: 'income',
  amounts: [120000],
};
const aged = {
  currency: 'USD',
  asOf,
  buckets: [{ fromDays: 1, toDays: 30 }, { fromDays: 31 }],
  contacts: [{ contactName: 'Maple', amounts: [100, 0], total: 100 }],
  totals: [100, 0],
};

const reports = [
  {
    kind: 'profit_and_loss',
    currency: 'USD',
    ...year,
    basis: 'accrual',
    columns: [year],
    rows: [row],
    netIncome: [120000],
  },
  {
    kind: 'balance_sheet',
    currency: 'USD',
    asOf,
    basis: 'cash',
    columns: [{ asOf }],
    rows: [{ ...row, section: 'current_year_earnings' }],
    totalAssets: [120000],
    totalLiabilities: [0],
    totalEquity: [120000],
  },
  {
    kind: 'trial_balance',
    currency: 'USD',
    asOf,
    basis: 'accrual',
    lines: [{ accountName: 'Sales', debit: 0, credit: 120000 }],
    totalDebit: 120000,
    totalCredit: 120000,
  },
  {
    kind: 'general_ledger',
    currency: 'USD',
    ...year,
    accounts: [
      {
        accountId: '1',
        accountName: 'Cash',
        opening: -5,
        lines: [],
        closing: -5,
      },
    ],
  },
  { kind: 'aged_receivables', ...aged },
  { kind: 'aged_payables', ...aged },
];

describe('Report', () => {
  it.each(reports)('reads $kind, and keeps it through JSON', report => {
    const text = JSON.stringify(Report.parse(report));
    expect(JSON.parse(text)).toStrictEqual(report);
  });

  it('refuses an amount below zero on a side of the trial balance', () => {
    const lines = [{ accountName: 'Sales', debit: 0, credit: -1 }];
    const report = { ...reports[2], lines };
    expect(Report.safeParse(report).success).toBe(false);
  });
});

describe('ReportRequest', () => {
  it.each([
    { kind: 'profit_and_loss', ...year, basis: 'cash' },
    { kind: 'balance_sheet', asOf, basis: 'accrual' },
    { kind: 'trial_balance', asOf, basis: 'accrual' },
    { kind: 'general_ledger', ...year, accountIds: ['1'] },
    { kind: 'aged_receivables', asOf },
    { kind: 'aged_payables', asOf },
  ])('accepts a request for $kind', request => {
    expect(ReportRequest.parse(request)).toEqual(request);
  });

  it.each([
    ['a period for a report at one date', { kind: 'balance_sheet', ...year }],
    [
      'a basis where there is none',
      { kind: 'aged_payables', asOf, basis: 'cash' },
    ],
    ['a report that does not exist', { kind: 'budget', asOf }],
  ])('refuses %s', (_what, request) => {
    expect(ReportRequest.safeParse(request).success).toBe(false);
  });
});
