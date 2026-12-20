import type { MinorAmount } from '../model/primitives';
import type { StatementRow, StatementSection } from '../model/reports';
import type { LedgerLine } from '../model/journals';
import { SECTION, balanceOf, usualSign } from './ledger';
import type { Entry } from './ledger';

/** The rows of one section: an account row for each account in it with lines, then its total. */
export interface Block {
  readonly rows: readonly StatementRow[];
  readonly total: MinorAmount;
}

/** The account rows of a section and their total. An amount on the usual side is positive. */
export function sectionOf(
  entries: readonly Entry[],
  section: StatementSection,
  test: (line: LedgerLine) => boolean,
): Block {
  const amounts = entries
    .filter(
      ({ account, lines }) =>
        SECTION[account.type] === section && lines.some(test),
    )
    .map(({ account, lines }) => ({
      account,
      amount: balanceOf(lines, test) * usualSign(account.type),
    }));
  const rows = amounts.map(({ account, amount }): StatementRow => ({
    kind: 'account',
    section,
    depth: 1,
    accountId: account.id,
    accountName: account.name,
    accountType: account.type,
    amounts: [amount],
  }));
  const total = amounts.reduce((sum, { amount }) => sum + amount, 0);
  return { rows: [...rows, totalRow(section, total)], total };
}

/** A total row of one column. */
export function totalRow(
  section: StatementSection,
  amount: MinorAmount,
): StatementRow {
  return { kind: 'total', section, depth: 0, amounts: [amount] };
}
