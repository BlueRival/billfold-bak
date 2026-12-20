import { classificationOf } from '../model/accounts';
import type { LedgerLine } from '../model/journals';
import type { LocalDate, MinorAmount } from '../model/primitives';
import type {
  BalanceSheet,
  ReportRequest,
  StatementRow,
} from '../model/reports';
import { balanceOf, fiscalYearStart, until, within } from './ledger';
import type { Entry, Ledger } from './ledger';
import { sectionOf, totalRow } from './rows';
import type { Block } from './rows';

type Request = Extract<ReportRequest, { kind: 'balance_sheet' }>;

/** The net income of the lines that pass the test. A profit is positive. */
function earnings(
  entries: readonly Entry[],
  test: (line: LedgerLine) => boolean,
): MinorAmount {
  return entries
    .filter(({ account }) => {
      const classification = classificationOf(account.type);
      return classification === 'revenue' || classification === 'expense';
    })
    .reduce((sum, { lines }) => sum - balanceOf(lines, test), 0);
}

const earningsRow = (
  section: 'retained_earnings' | 'current_year_earnings',
  amount: MinorAmount,
): StatementRow => ({ kind: 'account', section, depth: 1, amounts: [amount] });

/** The equity accounts, then retained and current year earnings, then the total of all three. */
function equityOf(ledger: Ledger, asOf: LocalDate): Block {
  const { entries } = ledger;
  const start = fiscalYearStart(
    asOf,
    ledger.fiscalYearStartMonth,
    ledger.fiscalYearStartDay,
  );
  const retained = earnings(entries, line => line.date < start);
  const current = earnings(entries, within(start, asOf));
  const accounts = sectionOf(entries, 'equity', until(asOf));
  const total = accounts.total + retained + current;
  return {
    rows: [
      ...accounts.rows.slice(0, -1),
      earningsRow('retained_earnings', retained),
      earningsRow('current_year_earnings', current),
      totalRow('equity', total),
    ],
    total,
  };
}

/**
 * Asset, liability and equity accounts as of `asOf`. Equity also holds the net income of every
 * fiscal year before the one that contains `asOf` (retained earnings) and of that year up to
 * `asOf` (current year earnings).
 */
export function balanceSheet(
  ledger: Ledger,
  { asOf, basis }: Request,
): BalanceSheet {
  const assets = sectionOf(ledger.entries, 'asset', until(asOf));
  const liabilities = sectionOf(ledger.entries, 'liability', until(asOf));
  const equity = equityOf(ledger, asOf);
  return {
    kind: 'balance_sheet',
    currency: ledger.currency,
    basis,
    asOf,
    columns: [{ asOf }],
    rows: [...assets.rows, ...liabilities.rows, ...equity.rows],
    totalAssets: [assets.total],
    totalLiabilities: [liabilities.total],
    totalEquity: [equity.total],
  };
}
