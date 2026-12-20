import { describe, expect, it } from 'vitest';
import {
  BalanceSheet,
  GeneralLedger,
  ProfitAndLoss,
  TrialBalance,
} from '../../../src/model/reports';
import { balanceSheet } from '../../../src/reports/balance-sheet';
import { generalLedger } from '../../../src/reports/general-ledger';
import { fiscalYearStart, ledgerOf } from '../../../src/reports/ledger';
import type { Ledger } from '../../../src/reports/ledger';
import { profitAndLoss } from '../../../src/reports/profit-and-loss';
import { trialBalance } from '../../../src/reports/trial-balance';
import { accounts, company, day, id, lines } from './books';

const opened = ledgerOf({ company, accounts, lines });
if (!opened.ok) {
  throw new Error('The fixture does not make a ledger.');
}
const ledger: Ledger = opened.value;
const asOf = day('2026-12-31');

describe('the ledger', () => {
  it('refuses a line for an account that is not in the chart', () => {
    const stray = lines
      .slice(0, 1)
      .map(line => ({ ...line, accountId: id('nowhere') }));
    const result = ledgerOf({ company, accounts, lines: [...lines, ...stray] });
    expect(result.ok || result.error.code).toBe('response_invalid');
  });

  it('starts the fiscal year on the day before or on the date, clamped to the month', () => {
    expect(fiscalYearStart(day('2026-12-31'), 7, 1)).toBe('2026-07-01');
    expect(fiscalYearStart(day('2026-06-30'), 7, 1)).toBe('2025-07-01');
    expect(fiscalYearStart(day('2026-07-01'), 7, 1)).toBe('2026-07-01');
    expect(fiscalYearStart(day('2026-03-15'), 2, 31)).toBe('2026-02-28');
    expect(fiscalYearStart(day('2024-02-29'), 2, 31)).toBe('2024-02-29');
    expect(fiscalYearStart(day('2026-01-01'), 1, 1)).toBe('2026-01-01');
  });
});

describe('the trial balance', () => {
  const report = trialBalance(ledger, {
    kind: 'trial_balance',
    asOf,
    basis: 'accrual',
  });

  it('balances, and shows each balance on its own side', () => {
    expect(TrialBalance.parse(report)).toEqual(report);
    expect(report.totalDebit).toBe(181000);
    expect(report.totalCredit).toBe(181000);
    const bank = report.lines.find(line => line.accountId === 'bank');
    const sales = report.lines.find(line => line.accountId === 'sales');
    expect(bank).toMatchObject({
      accountCode: '1000',
      debit: 100500,
      credit: 0,
    });
    expect(sales).toMatchObject({ debit: 0, credit: 80000 });
  });

  it('leaves out lines after the date', () => {
    const early = trialBalance(ledger, {
      kind: 'trial_balance',
      asOf: day('2025-07-01'),
      basis: 'accrual',
    });
    expect(early.lines.map(line => line.accountId)).toEqual([
      'bank',
      'capital',
    ]);
    expect(early.totalDebit).toBe(100000);
  });
});

const ofYear = (from: string, to: string): ProfitAndLoss =>
  profitAndLoss(ledger, {
    kind: 'profit_and_loss',
    from: day(from),
    to: day(to),
    basis: 'accrual',
  });

describe('the profit and loss', () => {
  it('gives the net income of each period', () => {
    const first = ofYear('2025-07-01', '2026-06-30');
    expect(ProfitAndLoss.parse(first)).toEqual(first);
    expect(first.netIncome).toEqual([20000]);
    expect(ofYear('2026-07-01', '2026-12-31').netIncome).toEqual([30500]);
  });

  it('lays out the sections in order, with a total for each', () => {
    const totals = ofYear('2025-07-01', '2026-12-31')
      .rows.filter(row => row.kind === 'total')
      .map(row => [row.section, row.amounts[0]]);
    expect(totals).toEqual([
      ['income', 80000],
      ['cost_of_sales', 20000],
      ['gross_profit', 60000],
      ['expense', 10000],
      ['operating_income', 50000],
      ['other_income', 1000],
      ['other_expense', 500],
      ['net_income', 50500],
    ]);
  });
});

const at = (date: string): BalanceSheet =>
  balanceSheet(ledger, {
    kind: 'balance_sheet',
    asOf: day(date),
    basis: 'accrual',
  });

describe('the balance sheet', () => {
  it('balances, with retained and current year earnings in equity', () => {
    const report = at('2026-12-31');
    expect(BalanceSheet.parse(report)).toEqual(report);
    expect(report.totalAssets).toEqual([150500]);
    expect(report.totalLiabilities).toEqual([0]);
    expect(report.totalEquity).toEqual([150500]);
    const earnings = report.rows
      .filter(row => row.accountId === undefined && row.kind === 'account')
      .map(row => [row.section, row.amounts[0]]);
    expect(earnings).toEqual([
      ['retained_earnings', 20000],
      ['current_year_earnings', 30500],
    ]);
  });

  it('counts a line on the first day of the fiscal year in the current year', () => {
    const report = at('2026-07-01');
    const amount = (section: string): number | undefined =>
      report.rows.find(row => row.section === section)?.amounts[0];
    expect(amount('retained_earnings')).toBe(20000);
    expect(amount('current_year_earnings')).toBe(30000);
    expect(report.totalAssets).toEqual([170000]);
    expect(report.totalLiabilities).toEqual([20000]);
  });
});

describe('the general ledger', () => {
  const half = {
    kind: 'general_ledger' as const,
    from: day('2026-07-01'),
    to: asOf,
  };

  it('gives the opening balance, the lines in the period and the closing balance', () => {
    const report = generalLedger(ledger, { ...half, accountIds: [id('bank')] });
    expect(GeneralLedger.parse(report)).toEqual(report);
    const [bank] = report.accounts;
    expect(report.accounts).toHaveLength(1);
    expect(bank?.opening).toBe(90000);
    expect(bank?.lines).toHaveLength(4);
    expect(bank?.closing).toBe(100500);
  });

  it('shows a credit balance as negative, and leaves out an account with nothing in it', () => {
    const report = generalLedger(ledger, half);
    const balance = (key: string): number | undefined =>
      report.accounts.find(entry => entry.accountId === key)?.closing;
    expect(balance('sales')).toBe(-80000);
    expect(balance('payables')).toBe(0);
    expect(balance('rent')).toBe(10000);
    const before = generalLedger(ledger, {
      ...half,
      from: day('2025-01-01'),
      to: day('2025-06-30'),
    });
    expect(before.accounts).toEqual([]);
  });
});
