import { z } from 'zod';
import { Account, AccountCreate, AccountUpdate } from './accounts';
import { Contact, ContactCreate, ContactUpdate } from './contacts';
import {
  Bill,
  BillCreate,
  BillUpdate,
  CreditNote,
  CreditNoteCreate,
  CreditNoteUpdate,
  Invoice,
  InvoiceCreate,
  InvoiceUpdate,
  VendorCredit,
  VendorCreditCreate,
  VendorCreditUpdate,
} from './documents';
import { Item, ItemCreate, ItemUpdate } from './items';
import {
  JournalEntry,
  JournalEntryCreate,
  JournalEntryUpdate,
} from './journals';
import {
  BillPayment,
  BillPaymentCreate,
  Payment,
  PaymentCreate,
} from './payments';
import { TaxRate } from './tax';
import { TrackingCategory, TrackingOption } from './tracking';

const NONE = z.never();

const SCHEMAS = {
  account: { read: Account, create: AccountCreate, update: AccountUpdate },
  contact: { read: Contact, create: ContactCreate, update: ContactUpdate },
  item: { read: Item, create: ItemCreate, update: ItemUpdate },
  tax_rate: { read: TaxRate, create: NONE, update: NONE },
  tracking_category: { read: TrackingCategory, create: NONE, update: NONE },
  tracking_option: { read: TrackingOption, create: NONE, update: NONE },
  invoice: { read: Invoice, create: InvoiceCreate, update: InvoiceUpdate },
  credit_note: {
    read: CreditNote,
    create: CreditNoteCreate,
    update: CreditNoteUpdate,
  },
  payment: { read: Payment, create: PaymentCreate, update: NONE },
  bill: { read: Bill, create: BillCreate, update: BillUpdate },
  vendor_credit: {
    read: VendorCredit,
    create: VendorCreditCreate,
    update: VendorCreditUpdate,
  },
  bill_payment: { read: BillPayment, create: BillPaymentCreate, update: NONE },
  journal_entry: {
    read: JournalEntry,
    create: JournalEntryCreate,
    update: JournalEntryUpdate,
  },
};

/** The types of records that have an id of their own: each `ObjectType` but `ledger_line`. */
export type RecordType = keyof typeof SCHEMAS;

type Schemas = typeof SCHEMAS;
export type ReadOf<K extends RecordType> = z.infer<Schemas[K]['read']>;
/** `never` when a record of this type cannot be created. */
export type CreateOf<K extends RecordType> = z.infer<Schemas[K]['create']>;
/** `never` when a record of this type cannot be updated. */
export type UpdateOf<K extends RecordType> = z.infer<Schemas[K]['update']>;

/** What a host can pass to create a record: the same with plain text for ids, dates and codes. */
export type CreateInputOf<K extends RecordType> = z.input<Schemas[K]['create']>;
/** What a host can pass to update a record. */
export type UpdateInputOf<K extends RecordType> = z.input<Schemas[K]['update']>;

/** The schemas of one type of record. */
export interface RecordSchemas<K extends RecordType> {
  readonly read: z.ZodType<ReadOf<K>>;
  readonly create: z.ZodType<CreateOf<K>, CreateInputOf<K>>;
  readonly update: z.ZodType<UpdateOf<K>, UpdateInputOf<K>>;
}

/** The one table of the records. Connectors and connections get their operations from it. */
export const RECORD_SCHEMAS: {
  readonly [K in RecordType]: RecordSchemas<K>;
} = SCHEMAS;
