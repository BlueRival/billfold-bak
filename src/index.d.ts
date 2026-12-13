// Early draft of the Billfold types. Any of them may change in any release before 1.0.0.

/** Calendar date, YYYY-MM-DD, with no time zone. */
export type LocalDate = string;

/** Moment in time, ISO 8601 in UTC with a Z suffix. */
export type Instant = string;

/** ISO 4217 alphabetic currency code, for example "USD". */
export type CurrencyCode = string;

/** Integer count of the currency's minor unit: cents for USD, whole yen for JPY. */
export type MinorAmount = number;

/** Id of a record in the accounting system. Opaque: do not parse it. */
export type RemoteId = string;

export type ErrorCode =
  | 'validation_failed'
  | 'unsupported'
  | 'auth_required'
  | 'permission_denied'
  | 'plan_restricted'
  | 'not_found'
  | 'conflict'
  | 'vendor_rejected'
  | 'rate_limited'
  | 'quota_exhausted'
  | 'unavailable'
  | 'timeout'
  | 'aborted'
  | 'vendor_response_invalid'
  | 'internal';

export interface BillfoldError {
  readonly code: ErrorCode;
  readonly message: string;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
}

/** Expected outcomes are returned as values, not thrown. */
export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: BillfoldError };

/** One page of a list. There are no more pages when nextCursor is absent. */
export interface Page<T> {
  readonly items: readonly T[];
  readonly nextCursor?: string;
}

/** Fields every record read from an accounting system carries. */
export interface RecordMeta {
  readonly id: RemoteId;
  readonly version?: string;
  readonly createdAt?: Instant;
  readonly updatedAt?: Instant;
}

export type RecordStatus = 'active' | 'archived';

export type AccountType =
  | 'bank'
  | 'accounts_receivable'
  | 'current_asset'
  | 'inventory'
  | 'fixed_asset'
  | 'non_current_asset'
  | 'accounts_payable'
  | 'credit_card'
  | 'current_liability'
  | 'non_current_liability'
  | 'equity'
  | 'income'
  | 'other_income'
  | 'cost_of_sales'
  | 'expense'
  | 'other_expense';

/** One account in the chart of accounts. */
export interface Account extends RecordMeta {
  readonly code?: string;
  readonly name: string;
  readonly description?: string;
  readonly type: AccountType;
  readonly status: RecordStatus;
  readonly currency?: CurrencyCode;
  readonly parentId?: RemoteId;
  readonly taxRateId?: RemoteId;
}

/** One side of a journal entry. */
export interface JournalLine {
  readonly id?: RemoteId;
  readonly accountId: RemoteId;
  readonly side: 'debit' | 'credit';
  readonly amount: MinorAmount;
  readonly description?: string;
}

export interface JournalEntry extends RecordMeta {
  readonly number?: string;
  readonly date: LocalDate;
  readonly currency: CurrencyCode;
  readonly status: 'draft' | 'posted' | 'void';
  readonly memo?: string;
  readonly lines: readonly JournalLine[];
}
