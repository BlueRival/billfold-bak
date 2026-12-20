import { z } from 'zod';
import {
  CurrencyCode,
  Decimal,
  LocalDate,
  MinorAmount,
  RemoteId,
} from './primitives';
import { RecordMeta } from './shared';

export const PaymentStatus = z.enum(['posted', 'void']);
export type PaymentStatus = z.infer<typeof PaymentStatus>;

const PaidDocument = z.enum([
  'invoice',
  'credit_note',
  'bill',
  'vendor_credit',
  'journal_entry',
]);

/** A part of a payment that is used for one document. */
export const PaymentAllocation = z
  .strictObject({
    documentType: PaidDocument,
    documentId: RemoteId,
    /** For a journal entry: negative when the entry is owed to the contact. */
    amount: MinorAmount,
  })
  .readonly();
export type PaymentAllocation = z.infer<typeof PaymentAllocation>;

// The allocations of a payment that can be used only for documents of these kinds.
function allocationsTo(
  kinds: readonly z.infer<typeof PaidDocument>[],
): z.ZodType<readonly PaymentAllocation[]> {
  return z
    .array(
      PaymentAllocation.refine(
        ({ documentType }) => kinds.includes(documentType),
        {
          path: ['documentType'],
          message: `The document must be one of: ${kinds.join(', ')}.`,
        },
      ),
    )
    .readonly();
}
const FromCustomer = allocationsTo(['invoice', 'credit_note', 'journal_entry']);
const ToVendor = allocationsTo(['bill', 'vendor_credit', 'journal_entry']);

const PaymentFields = {
  contactId: RemoteId,
  date: LocalDate,
  currency: CurrencyCode,
  exchangeRate: Decimal.exactOptional(),
  amount: MinorAmount,
  /** The account that the money goes into, or for a bill payment comes out of. */
  accountId: RemoteId.exactOptional(),
  reference: z.string().exactOptional(),
  memo: z.string().exactOptional(),
};
const ReadFields = {
  ...RecordMeta,
  ...PaymentFields,
  status: PaymentStatus,
  /** What is left of the amount after the allocations. */
  unallocated: MinorAmount,
};

type Allocated = {
  readonly amount: MinorAmount;
  readonly allocations: readonly PaymentAllocation[];
};

const CREDITS: readonly z.infer<typeof PaidDocument>[] = [
  'credit_note',
  'vendor_credit',
];

// A credit used for a document pays part of it, so it counts against the documents and not the amount.
// A journal entry counts with its own sign.
const isCovered = ({ amount, allocations }: Allocated): boolean =>
  allocations.reduce(
    (sum, part) =>
      CREDITS.includes(part.documentType)
        ? sum - part.amount
        : sum + part.amount,
    0,
  ) <= amount;
const NOT_COVERED = {
  path: ['allocations'],
  message: 'The allocations come to more than the amount of the payment.',
};

/** Money from a customer. */
export const Payment = z
  .strictObject({ ...ReadFields, allocations: FromCustomer })
  .readonly();
export type Payment = z.infer<typeof Payment>;
export const PaymentCreate = z
  .strictObject({ ...PaymentFields, allocations: FromCustomer })
  .readonly()
  .refine(isCovered, NOT_COVERED);
export type PaymentCreate = z.infer<typeof PaymentCreate>;

/** Money to a vendor. */
export const BillPayment = z
  .strictObject({ ...ReadFields, allocations: ToVendor })
  .readonly();
export type BillPayment = z.infer<typeof BillPayment>;
export const BillPaymentCreate = z
  .strictObject({ ...PaymentFields, allocations: ToVendor })
  .readonly()
  .refine(isCovered, NOT_COVERED);
export type BillPaymentCreate = z.infer<typeof BillPaymentCreate>;
