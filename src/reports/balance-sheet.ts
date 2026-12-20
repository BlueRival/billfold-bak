import { classificationOf } from '../model/accounts';
import type { MinorAmount } from '../model/primitives';
import type {
  BalanceSheet,
  ReportRequest,
  StatementRow,
} from '../model/reports';
import { balancesOf } from './balances';
import type { Balances } from './balances';
import { fiscalYearStart, until, within } from './ledger';
import type { Ledger } from './ledger';
import { sectionOf, totalRow } from './rows';
import type { Block } from './rows';

type Request = Extract<ReportRequest, { kind: 'balance_sheet' }>;

/** What a balance sheet is laid out from. Earnings are positive for a profit. */
export interface Sheet {
  readonly balances: Balances;
  readonly retainedEarnings: MinorAmount;
  readonly currentYearEarnings: MinorAmount;
}

const earningsRow = (
  section: 'retained_earnings' | 'current_year_earnings',
  amount: MinorAmount,
): StatementRow => ({ kind: 'account', section, depth: 1, amounts: [amount] });

/** The equity accounts, then retained and current year earnings, then the total of all three. */
function equityOf(sheet: Sheet): Block {
  const accounts = sectionOf(sheet.balances, 'equity');
  const total =
    accounts.total + sheet.retainedEarnings + sheet.currentYearEarnings;
  return {
    rows: [
      ...accounts.rows.slice(0, -1),
      earningsRow('retained_earnings', sheet.retainedEarnings),
      earningsRow('current_year_earnings', sheet.currentYearEarnings),
      totalRow('equity', total),
    ],
    total,
  };
}

/** Asset, liability and equity accounts, with the earnings in equity. */
export function balanceSheetOf(
  sheet: Sheet,
  { asOf, basis }: Request,
): BalanceSheet {
  const assets = sectionOf(sheet.balances, 'asset');
  const liabilities = sectionOf(sheet.balances, 'liability');
  const equity = equityOf(sheet);
  return {
    kind: 'balance_sheet',
    currency: sheet.balances.currency,
    basis,
    asOf,
    columns: [{ asOf }],
    rows: [...assets.rows, ...liabilities.rows, ...equity.rows],
    totalAssets: [assets.total],
    totalLiabilities: [liabilities.total],
    totalEquity: [equity.total],
  };
}

/** The net income in the balances. A profit is positive. */
function earningsOf({ accounts, amounts }: Balances): MinorAmount {
  return accounts
    .filter(account => {
      const classification = classificationOf(account.type);
      return classification === 'revenue' || classification === 'expense';
    })
    .reduce((sum, account) => sum - (amounts.get(account.id) ?? 0), 0);
}

/**
 * Asset, liability and equity accounts as of `asOf`. Equity also holds the net income of every
 * fiscal year before the one that contains `asOf` (retained earnings) and of that year up to
 * `asOf` (current year earnings).
 */
export function balanceSheet(ledger: Ledger, request: Request): BalanceSheet {
  const { asOf } = request;
  const start = fiscalYearStart(
    asOf,
    ledger.fiscalYearStartMonth,
    ledger.fiscalYearStartDay,
  );
  const sheet: Sheet = {
    balances: balancesOf(ledger, until(asOf)),
    retainedEarnings: earningsOf(balancesOf(ledger, line => line.date < start)),
    currentYearEarnings: earningsOf(balancesOf(ledger, within(start, asOf))),
  };
  return balanceSheetOf(sheet, request);
}
