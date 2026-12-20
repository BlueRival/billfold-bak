import type { LedgerLine } from '../model/journals';
import type { MinorAmount } from '../model/primitives';
import type {
  ProfitAndLoss,
  ReportRequest,
  StatementRow,
} from '../model/reports';
import { within } from './ledger';
import type { Entry, Ledger } from './ledger';
import { sectionOf, totalRow } from './rows';

type Request = Extract<ReportRequest, { kind: 'profit_and_loss' }>;

interface Statement {
  readonly rows: readonly StatementRow[];
  readonly netIncome: MinorAmount;
}

/**
 * The rows in the order income, cost of sales, gross profit, expense, operating income, other
 * income, other expense, net income.
 */
function statementOf(
  entries: readonly Entry[],
  test: (line: LedgerLine) => boolean,
): Statement {
  const income = sectionOf(entries, 'income', test);
  const cost = sectionOf(entries, 'cost_of_sales', test);
  const expense = sectionOf(entries, 'expense', test);
  const otherIncome = sectionOf(entries, 'other_income', test);
  const otherExpense = sectionOf(entries, 'other_expense', test);
  const grossProfit = income.total - cost.total;
  const operatingIncome = grossProfit - expense.total;
  const netIncome = operatingIncome + otherIncome.total - otherExpense.total;
  const rows = [
    ...income.rows,
    ...cost.rows,
    totalRow('gross_profit', grossProfit),
    ...expense.rows,
    totalRow('operating_income', operatingIncome),
    ...otherIncome.rows,
    ...otherExpense.rows,
    totalRow('net_income', netIncome),
  ];
  return { rows, netIncome };
}

/** Revenue and expense accounts over the period, both ends included. */
export function profitAndLoss(
  ledger: Ledger,
  { from, to, basis }: Request,
): ProfitAndLoss {
  const { rows, netIncome } = statementOf(ledger.entries, within(from, to));
  return {
    kind: 'profit_and_loss',
    currency: ledger.currency,
    basis,
    from,
    to,
    columns: [{ from, to }],
    rows,
    netIncome: [netIncome],
  };
}
