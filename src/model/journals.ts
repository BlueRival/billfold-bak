import { z } from 'zod';
import {
  CurrencyCode,
  Decimal,
  LocalDate,
  MinorAmount,
  RemoteId,
} from './primitives';
import { RecordMeta, Side, TrackingRef } from './shared';

const LineFields = {
  accountId: RemoteId,
  side: Side,
  /** Without the tax. */
  amount: MinorAmount.positive(),
  description: z.string().exactOptional(),
  contactId: RemoteId.exactOptional(),
  taxRateId: RemoteId.exactOptional(),
  /**
   * The tax on top of `amount`, on the same side. Absent when there is none. A write that gives a tax
   * rate and no tax amount leaves the tax to the accounting system.
   */
  taxAmount: MinorAmount.positive().exactOptional(),
  tracking: z.array(TrackingRef).readonly(),
};

export const JournalLine = z
  .strictObject({ id: RemoteId.exactOptional(), ...LineFields })
  .readonly();
export type JournalLine = z.infer<typeof JournalLine>;

export const JournalLineWrite = z
  .strictObject(LineFields)
  .readonly()
  .refine(
    line => line.taxAmount === undefined || line.taxRateId !== undefined,
    {
      path: ['taxAmount'],
      error: 'A tax amount needs the tax rate it was charged at.',
    },
  );
export type JournalLineWrite = z.infer<typeof JournalLineWrite>;

const EntryFields = {
  number: z.string().exactOptional(),
  date: LocalDate,
  currency: CurrencyCode,
  exchangeRate: Decimal.exactOptional(),
  memo: z.string().exactOptional(),
};

/** A set of debits and credits that someone entered by hand. */
export const JournalEntry = z
  .strictObject({
    ...RecordMeta,
    ...EntryFields,
    status: z.enum(['draft', 'posted', 'void']),
    lines: z.array(JournalLine).readonly(),
  })
  .readonly();
export type JournalEntry = z.infer<typeof JournalEntry>;

function total(lines: readonly JournalLineWrite[], side: Side): number {
  return lines
    .filter(line => line.side === side)
    .reduce((sum, line) => sum + line.amount + (line.taxAmount ?? 0), 0);
}

// A sum that is too large to be exact counts as different.
function isBalanced(lines: readonly JournalLineWrite[]): boolean {
  const debits = total(lines, 'debit');
  return Number.isSafeInteger(debits) && debits === total(lines, 'credit');
}

const EntryWrite = z.strictObject({
  ...EntryFields,
  lines: z.array(JournalLineWrite).min(2).readonly().refine(isBalanced, {
    error:
      'The debits and the credits must come to the same amount, with their tax.',
  }),
  /** True puts the entry in the books. False keeps it as a draft. */
  post: z.boolean(),
});
export const JournalEntryCreate = EntryWrite.readonly();
export type JournalEntryCreate = z.infer<typeof JournalEntryCreate>;
export const JournalEntryUpdate = EntryWrite.exactPartial().readonly();
export type JournalEntryUpdate = z.infer<typeof JournalEntryUpdate>;

/** What a ledger line comes from. */
export const LedgerSource = z.enum([
  'invoice',
  'credit_note',
  'payment',
  'bill',
  'vendor_credit',
  'bill_payment',
  'journal_entry',
  'bank_transaction',
  'other',
]);
export type LedgerSource = z.infer<typeof LedgerSource>;

/** One debit or credit of one account, whatever it comes from. Read only. */
export const LedgerLine = z
  .strictObject({
    id: RemoteId,
    sourceType: LedgerSource,
    sourceId: RemoteId.exactOptional(),
    date: LocalDate,
    accountId: RemoteId,
    side: Side,
    /** The amount in `currency`. */
    amount: MinorAmount.nonnegative(),
    currency: CurrencyCode,
    /** The amount in the home currency of the company. */
    homeAmount: MinorAmount.nonnegative(),
    description: z.string().exactOptional(),
    contactId: RemoteId.exactOptional(),
    tracking: z.array(TrackingRef).readonly(),
  })
  .readonly();
export type LedgerLine = z.infer<typeof LedgerLine>;
