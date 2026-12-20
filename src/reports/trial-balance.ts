import type { ReportRequest, TrialBalance } from '../model/reports';
import { balanceOf, until } from './ledger';
import type { Ledger } from './ledger';

type Request = Extract<ReportRequest, { kind: 'trial_balance' }>;

/**
 * The balance of each account that has lines on or before `asOf`, on the side it falls. The
 * debits and credits balance when the ledger does.
 */
export function trialBalance(
  ledger: Ledger,
  { asOf, basis }: Request,
): TrialBalance {
  const test = until(asOf);
  const lines = ledger.entries
    .filter(entry => entry.lines.some(test))
    .map(({ account, lines: posted }) => {
      const balance = balanceOf(posted, test);
      return {
        accountId: account.id,
        ...(account.code === undefined ? {} : { accountCode: account.code }),
        accountName: account.name,
        debit: Math.max(balance, 0),
        credit: Math.max(-balance, 0),
      };
    });
  const total = (side: 'debit' | 'credit'): number =>
    lines.reduce((sum, line) => sum + line[side], 0);
  return {
    kind: 'trial_balance',
    currency: ledger.currency,
    asOf,
    basis,
    lines,
    totalDebit: total('debit'),
    totalCredit: total('credit'),
  };
}
