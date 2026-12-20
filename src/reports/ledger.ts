import { classificationOf } from '../model/accounts';
import type { Account, AccountType } from '../model/accounts';
import type { CompanyInfo } from '../model/company';
import { createError } from '../model/errors';
import type { LedgerLine } from '../model/journals';
import type { CurrencyCode, MinorAmount } from '../model/primitives';
import { LocalDate } from '../model/primitives';
import type { StatementSection } from '../model/reports';
import { err, ok } from '../model/result';
import type { Result } from '../model/result';

// What core computes reports from (architecture.md section 6). Every amount is a home amount.

/** One account of the chart, with its ledger lines. */
export interface Entry {
  readonly account: Account;
  readonly lines: readonly LedgerLine[];
}

/** The ledger of one company, in the order of its chart of accounts. */
export interface Ledger {
  readonly currency: CurrencyCode;
  readonly fiscalYearStartMonth: number;
  readonly fiscalYearStartDay: number;
  readonly entries: readonly Entry[];
}

/** What the ledger is made from. */
export interface LedgerSource {
  readonly company: CompanyInfo;
  readonly accounts: readonly Account[];
  readonly lines: readonly LedgerLine[];
}

/** Groups the lines by account. A line for an account that is not in the chart is refused. */
export function ledgerOf({
  company,
  accounts,
  lines,
}: LedgerSource): Result<Ledger> {
  const known = new Set(accounts.map(account => account.id));
  if (lines.some(line => !known.has(line.accountId))) {
    return err(createError('response_invalid'));
  }
  return ok({
    currency: company.homeCurrency,
    fiscalYearStartMonth: company.fiscalYearStartMonth,
    fiscalYearStartDay: company.fiscalYearStartDay,
    entries: accounts.map(account => ({
      account,
      lines: lines.filter(line => line.accountId === account.id),
    })),
  });
}

/** Which statement section accounts of each type go in. */
export const SECTION: Readonly<Record<AccountType, StatementSection>> = {
  bank: 'asset',
  accounts_receivable: 'asset',
  current_asset: 'asset',
  inventory: 'asset',
  fixed_asset: 'asset',
  non_current_asset: 'asset',
  accounts_payable: 'liability',
  credit_card: 'liability',
  current_liability: 'liability',
  non_current_liability: 'liability',
  equity: 'equity',
  income: 'income',
  other_income: 'other_income',
  cost_of_sales: 'cost_of_sales',
  expense: 'expense',
  other_expense: 'other_expense',
};

/** The balance of the lines that pass the test. A debit balance is positive. */
export function balanceOf(
  lines: readonly LedgerLine[],
  test: (line: LedgerLine) => boolean,
): MinorAmount {
  return lines
    .filter(test)
    .reduce(
      (sum, line) =>
        sum + (line.side === 'debit' ? line.homeAmount : -line.homeAmount),
      0,
    );
}

/** 1 for an account whose usual balance is a debit, -1 for one whose usual balance is a credit. */
export function usualSign(type: AccountType): 1 | -1 {
  const classification = classificationOf(type);
  return classification === 'asset' || classification === 'expense' ? 1 : -1;
}

const pad = (value: number): string => String(value).padStart(2, '0');

/**
 * The first day of the fiscal year that contains the date. A start day past the end of its month
 * is the last day of that month.
 */
export function fiscalYearStart(
  date: LocalDate,
  month: number,
  day: number,
): LocalDate {
  const year = Number(date.slice(0, 4));
  const startIn = (inYear: number): LocalDate => {
    const last = new Date(Date.UTC(inYear, month, 0)).getUTCDate();
    return LocalDate.parse(
      `${String(inYear)}-${pad(month)}-${pad(Math.min(day, last))}`,
    );
  };
  const start = startIn(year);
  return start <= date ? start : startIn(year - 1);
}

/** Whether the date is in the period, both ends included. */
export const within =
  (from: LocalDate, to: LocalDate) =>
  (line: LedgerLine): boolean =>
    line.date >= from && line.date <= to;

/** Whether the date is on or before the day. */
export const until =
  (to: LocalDate) =>
  (line: LedgerLine): boolean =>
    line.date <= to;
