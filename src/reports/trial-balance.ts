import type { Account } from '../model/accounts';
import type { MinorAmount } from '../model/primitives';
import type { ReportRequest, TrialBalance } from '../model/reports';
import { balancesOf } from './balances';
import type { Balances } from './balances';
import { until } from './ledger';
import type { Ledger } from './ledger';

type Request = Extract<ReportRequest, { kind: 'trial_balance' }>;

/** The line of one account, its balance on the side it falls. */
const lineOf = (
  account: Account,
  balance: MinorAmount,
): TrialBalance['lines'][number] => ({
  accountId: account.id,
  ...(account.code === undefined ? {} : { accountCode: account.code }),
  accountName: account.name,
  debit: Math.max(balance, 0),
  credit: Math.max(-balance, 0),
});

/** The balance of each account that has one, on the side it falls, in the order of the chart. */
export function trialBalanceOf(
  { currency, accounts, amounts }: Balances,
  { asOf, basis }: Request,
): TrialBalance {
  const lines = accounts.flatMap(account => {
    const balance = amounts.get(account.id);
    return balance === undefined ? [] : [lineOf(account, balance)];
  });
  const total = (side: 'debit' | 'credit'): number =>
    lines.reduce((sum, line) => sum + line[side], 0);
  return {
    kind: 'trial_balance',
    currency,
    asOf,
    basis,
    lines,
    totalDebit: total('debit'),
    totalCredit: total('credit'),
  };
}

/**
 * The balance of each account that has lines on or before `asOf`. The debits and credits balance
 * when the ledger does.
 */
export function trialBalance(ledger: Ledger, request: Request): TrialBalance {
  return trialBalanceOf(balancesOf(ledger, until(request.asOf)), request);
}
