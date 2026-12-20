import { z } from 'zod';
import { MinorAmount, RemoteId } from '../model/primitives';
import type { LocalDate } from '../model/primitives';
import { ReportKind } from '../model/reports';
import type { ReportRequest } from '../model/reports';
import type { Result } from '../model/result';
import type { CallContext } from './context';

// What a connector gives for a report that its vendor computes (connector-contract.md section 5).
// Core lays the report out from it, the same way as a report it computes itself. Every amount is
// in the home currency, in minor units.

/** The balance of one account. A debit balance is positive. */
export const NativeBalance = z
  .strictObject({ accountId: RemoteId, balance: MinorAmount })
  .readonly();
export type NativeBalance = z.infer<typeof NativeBalance>;

const balances = { balances: z.array(NativeBalance).readonly() };

/** A trial balance or a profit and loss: the balance of each account that has one. */
export const NativeBalances = z.strictObject(balances).readonly();
export type NativeBalances = z.infer<typeof NativeBalances>;

/**
 * A balance sheet: the balance of each account that has one, without the net income of any
 * fiscal year in it, and that net income apart. Earnings are positive for a profit.
 */
export const NativeBalanceSheet = z
  .strictObject({
    ...balances,
    /** The net income of every fiscal year before the one that holds the day. */
    retainedEarnings: MinorAmount,
    /** The net income of the fiscal year that holds the day, up to the day. */
    currentYearEarnings: MinorAmount,
  })
  .readonly();
export type NativeBalanceSheet = z.infer<typeof NativeBalanceSheet>;

/** What one contact owes or is owed, with one amount for each of the default aging buckets. */
export const NativeAgedContact = z
  .strictObject({
    contactId: RemoteId,
    amounts: z.array(MinorAmount).readonly(),
  })
  .readonly();
export type NativeAgedContact = z.infer<typeof NativeAgedContact>;

/** An aged report: each contact that owes or is owed something on the day. */
export const NativeAging = z
  .strictObject({ contacts: z.array(NativeAgedContact).readonly() })
  .readonly();
export type NativeAging = z.infer<typeof NativeAging>;

/** The reports a connector can read from its vendor. Core computes the others. */
export const NativeReportKind = ReportKind.extract([
  'trial_balance',
  'profit_and_loss',
  'balance_sheet',
  'aged_receivables',
  'aged_payables',
]);
export type NativeReportKind = z.infer<typeof NativeReportKind>;

/** The schema of what a connector gives for each report it can read from its vendor. */
export const NATIVE_REPORT = {
  trial_balance: NativeBalances,
  profit_and_loss: NativeBalances,
  balance_sheet: NativeBalanceSheet,
  aged_receivables: NativeAging,
  aged_payables: NativeAging,
} as const satisfies Record<NativeReportKind, z.ZodType>;

export type NativeReportOf<K extends NativeReportKind> = z.infer<
  (typeof NATIVE_REPORT)[K]
>;

export type ReportRequestOf<K extends NativeReportKind> = Extract<
  ReportRequest,
  { kind: K }
>;

/** Given with the reports of one day, for a vendor that closes each fiscal year. */
export interface InFiscalYear {
  /** The first day of the fiscal year that holds `asOf`. */
  readonly fiscalYearStart: LocalDate;
}

/** What a handler is asked for each report. */
export interface NativeRequests {
  readonly trial_balance: ReportRequestOf<'trial_balance'> & InFiscalYear;
  readonly profit_and_loss: ReportRequestOf<'profit_and_loss'>;
  readonly balance_sheet: ReportRequestOf<'balance_sheet'> & InFiscalYear;
  readonly aged_receivables: ReportRequestOf<'aged_receivables'>;
  readonly aged_payables: ReportRequestOf<'aged_payables'>;
}

/**
 * The reports a connector reads from its vendor. Core calls one for each basis that the adapter
 * lists for the report, and computes the report itself when it has no handler.
 */
export type ReportHandlers = {
  readonly [K in NativeReportKind]?: (
    ctx: CallContext,
    request: NativeRequests[K],
  ) => Promise<Result<NativeReportOf<K>>>;
};
