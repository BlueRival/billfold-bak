import type { GeneralLedger, ReportRequest } from '../model/reports';
import { balanceOf, within } from './ledger';
import type { Ledger } from './ledger';

type Request = Extract<ReportRequest, { kind: 'general_ledger' }>;

/**
 * For each account asked for (every account when none is named) that has a balance or lines: the
 * balance before `from`, the lines in the period in date order, and the balance at `to`. A debit
 * balance is positive.
 */
export function generalLedger(
  ledger: Ledger,
  { from, to, accountIds }: Request,
): GeneralLedger {
  const asked = accountIds === undefined ? undefined : new Set(accountIds);
  const inPeriod = within(from, to);
  const accounts = ledger.entries
    .filter(({ account }) => asked === undefined || asked.has(account.id))
    .map(({ account, lines }) => {
      const opening = balanceOf(lines, line => line.date < from);
      const period = lines
        .filter(inPeriod)
        .toSorted((left, right) => left.date.localeCompare(right.date));
      return {
        accountId: account.id,
        accountName: account.name,
        opening,
        lines: period,
        closing: opening + balanceOf(period, () => true),
      };
    })
    .filter(entry => entry.opening !== 0 || entry.lines.length > 0);
  return {
    kind: 'general_ledger',
    currency: ledger.currency,
    from,
    to,
    accounts,
  };
}
