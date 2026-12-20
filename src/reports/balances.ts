import type { Account } from '../model/accounts';
import type { CompanyInfo } from '../model/company';
import { createError } from '../model/errors';
import type { LedgerLine } from '../model/journals';
import type { CurrencyCode, MinorAmount, RemoteId } from '../model/primitives';
import { err, ok } from '../model/result';
import type { Result } from '../model/result';
import { balanceOf } from './ledger';
import type { Ledger } from './ledger';

// What a statement is laid out from, whether core computed the balances from ledger lines or a
// connector read them from the vendor's report (architecture.md section 6).

/** The chart of accounts, and a balance for each account that has one. A debit balance is positive. */
export interface Balances {
  readonly currency: CurrencyCode;
  readonly accounts: readonly Account[];
  readonly amounts: ReadonlyMap<RemoteId, MinorAmount>;
}

/** The balance of each account that has lines that pass the test. */
export function balancesOf(
  ledger: Ledger,
  test: (line: LedgerLine) => boolean,
): Balances {
  return {
    currency: ledger.currency,
    accounts: ledger.entries.map(({ account }) => account),
    amounts: new Map(
      ledger.entries
        .filter(({ lines }) => lines.some(test))
        .map(({ account, lines }) => [account.id, balanceOf(lines, test)]),
    ),
  };
}

/** What a connector read: the balance of each account. */
export interface BalanceSource {
  readonly company: CompanyInfo;
  readonly accounts: readonly Account[];
  readonly balances: readonly {
    readonly accountId: RemoteId;
    readonly balance: MinorAmount;
  }[];
}

/** The balances, when each is for one account of the chart and no account has two. */
export function balancesFrom({
  company,
  accounts,
  balances,
}: BalanceSource): Result<Balances> {
  const known = new Set(accounts.map(account => account.id));
  const amounts = new Map(
    balances.map(({ accountId, balance }) => [accountId, balance]),
  );
  const isValid =
    amounts.size === balances.length &&
    balances.every(({ accountId }) => known.has(accountId));
  return isValid
    ? ok({ currency: company.homeCurrency, accounts, amounts })
    : err(createError('response_invalid'));
}
