import { z } from 'zod';
import {
  CurrencyCode,
  Decimal,
  LocalDate,
  MinorAmount,
  RemoteId,
} from './primitives';
import { RecordMeta, TaxMode, TrackingRef } from './shared';

export const DocumentStatus = z.enum([
  /** Not in the books yet. */
  'draft',
  /** Submitted, and not approved yet. */
  'awaiting_approval',
  /** In the books, with something left to pay or to use. */
  'open',
  /** In the books, with nothing left to pay or to use. */
  'closed',
  'void',
]);
export type DocumentStatus = z.infer<typeof DocumentStatus>;

const LineFields = {
  description: z.string().exactOptional(),
  itemId: RemoteId.exactOptional(),
  accountId: RemoteId.exactOptional(),
  quantity: Decimal.exactOptional(),
  unitPrice: Decimal.exactOptional(),
  discountPercent: Decimal.exactOptional(),
  /** The line after its discount. It includes tax only when `taxMode` is `inclusive`. */
  amount: MinorAmount,
  taxRateId: RemoteId.exactOptional(),
  taxAmount: MinorAmount.exactOptional(),
  tracking: z.array(TrackingRef).readonly(),
};

export const DocumentLine = z
  .strictObject({ id: RemoteId.exactOptional(), ...LineFields })
  .readonly();
export type DocumentLine = z.infer<typeof DocumentLine>;

export const DocumentLineWrite = z.strictObject(LineFields).readonly();
export type DocumentLineWrite = z.infer<typeof DocumentLineWrite>;

/** A part of a credit that is used to pay a document. */
export const CreditAllocation = z
  .strictObject({
    /** An invoice for a credit note, a bill for a vendor credit. */
    documentId: RemoteId,
    amount: MinorAmount,
    date: LocalDate.exactOptional(),
  })
  .readonly();
export type CreditAllocation = z.infer<typeof CreditAllocation>;

const DocumentFields = {
  number: z.string().exactOptional(),
  contactId: RemoteId,
  issueDate: LocalDate,
  /** Every amount on the document is in this currency. */
  currency: CurrencyCode,
  /** How many units of the home currency one unit of the document's currency is worth. */
  exchangeRate: Decimal.exactOptional(),
  taxMode: TaxMode,
  reference: z.string().exactOptional(),
  memo: z.string().exactOptional(),
};
const OwedFields = {
  ...DocumentFields,
  dueDate: LocalDate.exactOptional(),
};
const Allocations = z.array(CreditAllocation).readonly();

// What only a read has, and what only a write has.
const ReadFields = {
  ...RecordMeta,
  status: DocumentStatus,
  lines: z.array(DocumentLine).readonly(),
  subtotal: MinorAmount,
  taxTotal: MinorAmount,
  total: MinorAmount,
  /** What is still due, or for a credit what is not used yet. */
  balance: MinorAmount,
};
const WriteFields = {
  lines: z.array(DocumentLineWrite).min(1).readonly(),
  /** True puts the document in the books. False keeps it as a draft. */
  post: z.boolean(),
};

const OwedRead = z.strictObject({ ...ReadFields, ...OwedFields });
const OwedWrite = z.strictObject({ ...WriteFields, ...OwedFields });
const CreditRead = z.strictObject({
  ...ReadFields,
  ...DocumentFields,
  allocations: Allocations,
});
const CreditWrite = z.strictObject({
  ...WriteFields,
  ...DocumentFields,
  allocations: Allocations.exactOptional(),
});

/** What a customer owes the company. */
export const Invoice = OwedRead.readonly();
export type Invoice = z.infer<typeof Invoice>;
export const InvoiceCreate = OwedWrite.readonly();
export type InvoiceCreate = z.infer<typeof InvoiceCreate>;
export const InvoiceUpdate = OwedWrite.exactPartial().readonly();
export type InvoiceUpdate = z.infer<typeof InvoiceUpdate>;

/** What the company owes a vendor. */
export const Bill = OwedRead.readonly();
export type Bill = z.infer<typeof Bill>;
export const BillCreate = OwedWrite.readonly();
export type BillCreate = z.infer<typeof BillCreate>;
export const BillUpdate = OwedWrite.exactPartial().readonly();
export type BillUpdate = z.infer<typeof BillUpdate>;

/** A credit that the company gives a customer. */
export const CreditNote = CreditRead.readonly();
export type CreditNote = z.infer<typeof CreditNote>;
export const CreditNoteCreate = CreditWrite.readonly();
export type CreditNoteCreate = z.infer<typeof CreditNoteCreate>;
export const CreditNoteUpdate = CreditWrite.exactPartial().readonly();
export type CreditNoteUpdate = z.infer<typeof CreditNoteUpdate>;

/** A credit that a vendor gives the company. */
export const VendorCredit = CreditRead.readonly();
export type VendorCredit = z.infer<typeof VendorCredit>;
export const VendorCreditCreate = CreditWrite.readonly();
export type VendorCreditCreate = z.infer<typeof VendorCreditCreate>;
export const VendorCreditUpdate = CreditWrite.exactPartial().readonly();
export type VendorCreditUpdate = z.infer<typeof VendorCreditUpdate>;
