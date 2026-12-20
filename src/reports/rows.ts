import type { MinorAmount } from '../model/primitives';
import type { StatementRow, StatementSection } from '../model/reports';
import type { Balances } from './balances';
import { SECTION, usualSign } from './ledger';

/** The rows of one section: an account row for each account in it with a balance, then its total. */
export interface Block {
  readonly rows: readonly StatementRow[];
  readonly total: MinorAmount;
}

/** The account rows of a section and their total. An amount on the usual side is positive. */
export function sectionOf(
  { accounts, amounts }: Balances,
  section: StatementSection,
): Block {
  const shown = accounts.flatMap(account => {
    const balance = amounts.get(account.id);
    return SECTION[account.type] === section && balance !== undefined
      ? [{ account, amount: balance * usualSign(account.type) }]
      : [];
  });
  const rows = shown.map(({ account, amount }): StatementRow => ({
    kind: 'account',
    section,
    depth: 1,
    accountId: account.id,
    accountName: account.name,
    accountType: account.type,
    amounts: [amount],
  }));
  const total = shown.reduce((sum, { amount }) => sum + amount, 0);
  return { rows: [...rows, totalRow(section, total)], total };
}

/** A total row of one column. */
export function totalRow(
  section: StatementSection,
  amount: MinorAmount,
): StatementRow {
  return { kind: 'total', section, depth: 0, amounts: [amount] };
}
