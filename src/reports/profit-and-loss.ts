import type { MinorAmount } from '../model/primitives';
import type {
  ProfitAndLoss,
  ReportRequest,
  StatementRow,
} from '../model/reports';
import { balancesOf } from './balances';
import type { Balances } from './balances';
import { within } from './ledger';
import type { Ledger } from './ledger';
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
function statementOf(balances: Balances): Statement {
  const income = sectionOf(balances, 'income');
  const cost = sectionOf(balances, 'cost_of_sales');
  const expense = sectionOf(balances, 'expense');
  const otherIncome = sectionOf(balances, 'other_income');
  const otherExpense = sectionOf(balances, 'other_expense');
  const grossProfit = income.total - cost.total;
  const operatingIncome = grossProfit - expense.total;
  const netIncome = operatingIncome + otherIncome.total - otherExpense.total;
  return {
    rows: [
      ...income.rows,
      ...cost.rows,
      totalRow('gross_profit', grossProfit),
      ...expense.rows,
      totalRow('operating_income', operatingIncome),
      ...otherIncome.rows,
      ...otherExpense.rows,
      totalRow('net_income', netIncome),
    ],
    netIncome,
  };
}

/** Revenue and expense accounts with a balance, laid out as a statement. */
export function profitAndLossOf(
  balances: Balances,
  { from, to, basis }: Request,
): ProfitAndLoss {
  const { rows, netIncome } = statementOf(balances);
  return {
    kind: 'profit_and_loss',
    currency: balances.currency,
    basis,
    from,
    to,
    columns: [{ from, to }],
    rows,
    netIncome: [netIncome],
  };
}

/** Revenue and expense accounts over the period, both ends included. */
export function profitAndLoss(ledger: Ledger, request: Request): ProfitAndLoss {
  return profitAndLossOf(
    balancesOf(ledger, within(request.from, request.to)),
    request,
  );
}
