import { z } from 'zod';
import { AccountType } from './accounts';
import { LedgerLine } from './journals';
import { CurrencyCode, LocalDate, MinorAmount, RemoteId } from './primitives';

export const ReportKind = z.enum([
  'trial_balance',
  'profit_and_loss',
  'balance_sheet',
  'general_ledger',
  'aged_receivables',
  'aged_payables',
]);
export type ReportKind = z.infer<typeof ReportKind>;

export const ReportBasis = z.enum(['accrual', 'cash']);
export type ReportBasis = z.infer<typeof ReportBasis>;

/** The period or the date that one column of amounts is for. */
export const ReportColumn = z
  .strictObject({
    from: LocalDate.exactOptional(),
    to: LocalDate.exactOptional(),
    asOf: LocalDate.exactOptional(),
  })
  .readonly();
export type ReportColumn = z.infer<typeof ReportColumn>;

/** The parts of a statement, in the order in which they appear. */
export const StatementSection = z.enum([
  'income',
  'cost_of_sales',
  'gross_profit',
  'expense',
  'operating_income',
  'other_income',
  'other_expense',
  'net_income',
  'asset',
  'liability',
  'equity',
  'retained_earnings',
  'current_year_earnings',
]);
export type StatementSection = z.infer<typeof StatementSection>;

// One amount for each column of the report.
const Amounts = z.array(MinorAmount).readonly();

export const StatementRow = z
  .strictObject({
    kind: z.enum(['header', 'account', 'total']),
    section: StatementSection,
    /** How far the row is indented. */
    depth: z.int().nonnegative(),
    /** Absent on an `account` row for an amount that belongs to no account. */
    accountId: RemoteId.exactOptional(),
    accountName: z.string().exactOptional(),
    accountType: AccountType.exactOptional(),
    /** One for each column. An amount on the usual side of its section is positive. */
    amounts: Amounts,
  })
  .readonly();
export type StatementRow = z.infer<typeof StatementRow>;

const Period = { from: LocalDate, to: LocalDate };
const AtDate = { asOf: LocalDate };
const Based = { basis: ReportBasis };
const Statement = {
  currency: CurrencyCode,
  ...Based,
  columns: z.array(ReportColumn).readonly(),
  rows: z.array(StatementRow).readonly(),
};

export const ProfitAndLoss = z
  .strictObject({
    kind: z.literal('profit_and_loss'),
    ...Statement,
    ...Period,
    netIncome: Amounts,
  })
  .readonly();
export type ProfitAndLoss = z.infer<typeof ProfitAndLoss>;

export const BalanceSheet = z
  .strictObject({
    kind: z.literal('balance_sheet'),
    ...Statement,
    ...AtDate,
    totalAssets: Amounts,
    totalLiabilities: Amounts,
    totalEquity: Amounts,
  })
  .readonly();
export type BalanceSheet = z.infer<typeof BalanceSheet>;

const TrialBalanceLine = z
  .strictObject({
    accountId: RemoteId.exactOptional(),
    accountCode: z.string().exactOptional(),
    accountName: z.string(),
    debit: MinorAmount.nonnegative(),
    credit: MinorAmount.nonnegative(),
  })
  .readonly();

export const TrialBalance = z
  .strictObject({
    kind: z.literal('trial_balance'),
    currency: CurrencyCode,
    ...AtDate,
    ...Based,
    lines: z.array(TrialBalanceLine).readonly(),
    totalDebit: MinorAmount,
    totalCredit: MinorAmount,
  })
  .readonly();
export type TrialBalance = z.infer<typeof TrialBalance>;

const LedgerAccount = z
  .strictObject({
    accountId: RemoteId,
    accountName: z.string(),
    /** The balance before the period. A debit balance is positive. */
    opening: MinorAmount,
    lines: z.array(LedgerLine).readonly(),
    /** The balance at the end of the period. A debit balance is positive. */
    closing: MinorAmount,
  })
  .readonly();

export const GeneralLedger = z
  .strictObject({
    kind: z.literal('general_ledger'),
    currency: CurrencyCode,
    ...Period,
    accounts: z.array(LedgerAccount).readonly(),
  })
  .readonly();
export type GeneralLedger = z.infer<typeof GeneralLedger>;

/** A range of days past the due date. The last range has no `toDays`. */
export const AgingBucket = z
  .strictObject({ fromDays: z.int(), toDays: z.int().exactOptional() })
  .readonly();
export type AgingBucket = z.infer<typeof AgingBucket>;

const AgedContact = z
  .strictObject({
    contactId: RemoteId.exactOptional(),
    contactName: z.string(),
    /** One for each bucket. */
    amounts: Amounts,
    total: MinorAmount,
  })
  .readonly();

export const AgedReport = z
  .strictObject({
    kind: z.enum(['aged_receivables', 'aged_payables']),
    currency: CurrencyCode,
    ...AtDate,
    buckets: z.array(AgingBucket).readonly(),
    contacts: z.array(AgedContact).readonly(),
    /** One for each bucket. */
    totals: Amounts,
  })
  .readonly();
export type AgedReport = z.infer<typeof AgedReport>;

/** Any report. `kind` says which. */
export const Report = z.discriminatedUnion('kind', [
  ProfitAndLoss,
  BalanceSheet,
  TrialBalance,
  GeneralLedger,
  AgedReport,
]);
export type Report = z.infer<typeof Report>;

/** Which report to make, and for which time. */
export const ReportRequest = z.discriminatedUnion('kind', [
  z
    .strictObject({
      kind: z.literal('profit_and_loss'),
      ...Period,
      ...Based,
    })
    .readonly(),
  z
    .strictObject({ kind: z.literal('balance_sheet'), ...AtDate, ...Based })
    .readonly(),
  z
    .strictObject({ kind: z.literal('trial_balance'), ...AtDate, ...Based })
    .readonly(),
  z
    .strictObject({
      kind: z.literal('general_ledger'),
      ...Period,
      accountIds: z.array(RemoteId).readonly().exactOptional(),
    })
    .readonly(),
  z.strictObject({ kind: z.literal('aged_receivables'), ...AtDate }).readonly(),
  z.strictObject({ kind: z.literal('aged_payables'), ...AtDate }).readonly(),
]);
export type ReportRequest = z.infer<typeof ReportRequest>;
