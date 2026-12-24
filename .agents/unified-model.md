# Unified model

This is the language core and every connector speak. Every type is `z.infer` of a schema below. The code here is
the design: field names, types, enums and rules are decided. Check exact zod 4 API names against the zod
documentation while writing `src/model/`.

## 1. Conventions

- Every object is plain, readonly data that survives `JSON.stringify` and `JSON.parse` unchanged.
- Optional fields are absent when unknown, never `null`. (`exactOptionalPropertyTypes` enforces it.)
- Ids are opaque strings. A connector may compose them (for example `customer:42`) when the vendor's own ids are not
  unique across what the unified model merges. Hosts never parse them.
- Money is an integer count of the currency's minor unit (cents for USD, none for JPY, thousandths for BHD).
  Amounts on a document are in the document's currency, named once on the document.
- Quantities, unit prices, rates and percentages are decimal strings, never floats.
- Calendar dates (invoice date, due date) are `LocalDate` strings `YYYY-MM-DD` with no time zone.
- Moments in time (created, updated) are `Instant` strings in UTC with a `Z` suffix.
- Read shapes and write shapes are separate schemas. Write shapes never contain ids of the record itself, versions,
  timestamps, or totals the vendor computes.

## 2. Primitives (`model/primitives.ts`)

```ts
// Internal, except in a connector's manifest.
export const ConnectorId = z.string().regex(/^[a-z][a-z0-9-]{1,39}$/).brand<'ConnectorId'>();
export const GrantId = z.string().min(1).max(128).brand<'GrantId'>();   // internal; one per sign-in
export const TenantId = z.string().min(1).max(256).brand<'TenantId'>();
export const RemoteId = z.string().min(1).max(256).brand<'RemoteId'>();

export const CurrencyCode = z.string().regex(/^[A-Z]{3}$/).brand<'CurrencyCode'>();   // ISO 4217 alphabetic
export const CountryCode = z.string().regex(/^[A-Z]{2}$/).brand<'CountryCode'>();     // ISO 3166-1 alpha-2

// Integer count of minor units. Safe integer range only.
export const MinorAmount = z.number().int().safe();

// Decimal string. No exponent, no plus sign, no leading zeros except "0".
export const Decimal = z.string().regex(/^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/).brand<'Decimal'>();

// YYYY-MM-DD and a real calendar date: 2026-02-30 is refused.
export const LocalDate = z.iso.date().brand<'LocalDate'>();

// UTC instant, e.g. 2026-12-13T07:10:00Z or with milliseconds.
export const Instant = z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?Z$/).brand<'Instant'>();

export const RecordStatus = z.enum(['active', 'archived']);
```

### 2.1 Money helpers (`model/money.ts`)

- A table of ISO 4217 minor-unit exponents, generated from the ISO 4217 list. The file names its source and the
  date it was taken.
- A second table holds the currencies that ISO 4217 retired since 2013, because old documents still have them. Their
  digits are from the ISO 4217 lists of the years when they were current.
- `toMinorUnits(value: string | number, currency: CurrencyCode): Result<MinorAmount>`. Converts by decimal string
  arithmetic, never by multiplying floats. A number is first turned into its shortest round-trip string
  (`String(n)`). More fraction digits than the currency allows is an error; Billfold never rounds money silently. An
  unknown currency is an error.
- `fromMinorUnits(amount: MinorAmount, currency: CurrencyCode): Result<Decimal>`.
- `@billfold/server` exports both, for hosts that show amounts or take them from a person. Their error is
  `validation_failed`, and `issues` names the argument that is wrong. Where the value came from an accounting system,
  the code that reads the response turns the error into `response_invalid`.
- If a real vendor fixture ever shows a total with more digits than its currency allows, that is a design question
  for the owner, not a rounding rule to invent.

## 3. Shared parts (`model/shared.ts`)

```ts
// Fields every vendor record carries on read.
const RecordMeta = {
  id: RemoteId,
  version: z.string().min(1).optional(),     // opaque concurrency token, present only when the vendor has one
  createdAt: Instant.optional(),
  updatedAt: Instant.optional(),
};

export const Address = z.object({
  kind: z.enum(['billing', 'shipping', 'other']),
  line1: z.string().optional(),
  line2: z.string().optional(),
  line3: z.string().optional(),
  city: z.string().optional(),
  region: z.string().optional(),            // state, province, county
  postalCode: z.string().optional(),
  country: z.string().optional(),           // the country's name as it is stored in the company
  countryCode: CountryCode.optional(),      // when the vendor gives a code or the name maps without doubt
}).readonly();

export const TrackingRef = z.object({ categoryId: RemoteId, optionId: RemoteId }).readonly();

export const TaxMode = z.enum(['exclusive', 'inclusive', 'none']);
export const Side = z.enum(['debit', 'credit']);
```

## 4. Company and setup objects

```ts
export const CompanyInfo = z.object({
  tenantId: TenantId,
  name: z.string().min(1),
  legalName: z.string().optional(),
  homeCurrency: CurrencyCode,
  countryCode: CountryCode.optional(),
  fiscalYearStartMonth: z.number().int().min(1).max(12),
  fiscalYearStartDay: z.number().int().min(1).max(31),
  taxNumber: z.string().optional(),
  timeZone: z.string().optional(),           // IANA name when the vendor gives one
  multiCurrency: z.boolean().optional(),
}).readonly();

// Account type decides classification; classification is never stored separately.
export const AccountType = z.enum([
  'bank', 'accounts_receivable', 'current_asset', 'inventory', 'fixed_asset', 'non_current_asset',
  'accounts_payable', 'credit_card', 'current_liability', 'non_current_liability',
  'equity',
  'income', 'other_income',
  'cost_of_sales', 'expense', 'other_expense',
]);
export type AccountClassification = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
// classificationOf(type: AccountType): AccountClassification is a total function in model/accounts.ts.

export const Account = z.object({
  ...RecordMeta,
  code: z.string().optional(),
  name: z.string().min(1),
  description: z.string().optional(),
  type: AccountType,
  status: RecordStatus,
  currency: CurrencyCode.optional(),
  parentId: RemoteId.optional(),
  taxRateId: RemoteId.optional(),
}).readonly();
export const AccountCreate = z.object({
  code: z.string().optional(), name: z.string().min(1), description: z.string().optional(),
  type: AccountType, currency: CurrencyCode.optional(), parentId: RemoteId.optional(), taxRateId: RemoteId.optional(),
}).readonly();

export const Contact = z.object({
  ...RecordMeta,
  name: z.string().min(1),                  // display name
  isCustomer: z.boolean(),
  isVendor: z.boolean(),
  status: RecordStatus,
  companyName: z.string().optional(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  email: z.string().optional(),             // as stored by the vendor; not re-validated
  phone: z.string().optional(),
  website: z.string().optional(),
  taxNumber: z.string().optional(),
  currency: CurrencyCode.optional(),
  accountNumber: z.string().optional(),     // the company's own reference for this contact
  addresses: z.array(Address).readonly(),  // read back in the order of their kinds: billing, shipping, other
}).readonly();
export const ContactCreate = /* Contact without RecordMeta and status */;

export const ItemType = z.enum(['inventory', 'non_inventory', 'service']);
const ItemSide = z.object({
  unitPrice: Decimal.optional(), accountId: RemoteId.optional(),
  taxRateId: RemoteId.optional(), description: z.string().optional(),
}).readonly();
export const Item = z.object({
  ...RecordMeta,
  name: z.string().min(1),
  code: z.string().optional(),               // SKU
  description: z.string().optional(),
  type: ItemType,
  status: RecordStatus,
  sales: ItemSide.optional(),
  purchase: ItemSide.optional(),
  quantityOnHand: Decimal.optional(),
}).readonly();
export const ItemCreate = /* Item without RecordMeta, status, quantityOnHand */;

export const TaxRate = z.object({
  ...RecordMeta,
  name: z.string().min(1),
  code: z.string().optional(),
  ratePercent: Decimal,                      // effective rate, "8.25" means 8.25 percent
  status: RecordStatus,
  appliesTo: z.array(z.enum(['sales', 'purchases'])).readonly().optional(),
}).readonly();                               // read only in version 1

export const TrackingKind = z.enum(['class', 'department', 'location', 'project', 'custom']);
export const TrackingCategory = z.object({
  ...RecordMeta, name: z.string().min(1), kind: TrackingKind, status: RecordStatus,
}).readonly();                               // read only in version 1
export const TrackingOption = z.object({
  ...RecordMeta, categoryId: RemoteId, name: z.string().min(1), status: RecordStatus, parentId: RemoteId.optional(),
}).readonly();                               // read only in version 1
```

Vendors that keep customers and vendors as separate records (QuickBooks Online, NetSuite, Sage Intacct,
FreshBooks) return each as its own `Contact` with exactly one of `isCustomer` or `isVendor` true, and compose ids so
they cannot collide. Their capabilities say `contactRoles: 'separate'`, and creating a contact with both or neither
flag returns `validation_failed`.

## 5. Documents: invoices, credit notes, bills, vendor credits

One base shape, four kinds. The kind decides which contact role and which allocation targets are valid.

```ts
export const DocumentStatus = z.enum([
  'draft',                 // not posted
  'awaiting_approval',     // submitted, not yet approved
  'open',                  // posted, balance above zero
  'closed',                // posted, balance zero (paid, or credit fully used)
  'void',
]);

export const DocumentLine = z.object({
  id: RemoteId.optional(),
  description: z.string().optional(),
  itemId: RemoteId.optional(),
  accountId: RemoteId.optional(),
  quantity: Decimal.optional(),
  unitPrice: Decimal.optional(),
  discountPercent: Decimal.optional(),
  amount: MinorAmount,                  // line total after discount; tax included only when taxMode is 'inclusive'
  taxRateId: RemoteId.optional(),
  taxAmount: MinorAmount.optional(),
  tracking: z.array(TrackingRef).readonly(),
}).readonly();

const DocumentBase = {
  ...RecordMeta,
  number: z.string().optional(),
  contactId: RemoteId,
  status: DocumentStatus,
  issueDate: LocalDate,
  currency: CurrencyCode,
  exchangeRate: Decimal.optional(),     // home currency units per one document currency unit
  taxMode: TaxMode,
  lines: z.array(DocumentLine).readonly(),
  subtotal: MinorAmount,
  taxTotal: MinorAmount,
  total: MinorAmount,
  balance: MinorAmount,                 // still due (invoice, bill) or still unused (credit note, vendor credit)
  reference: z.string().optional(),
  memo: z.string().optional(),
};

export const Invoice = z.object({ ...DocumentBase, dueDate: LocalDate.optional() }).readonly();
export const Bill = z.object({ ...DocumentBase, dueDate: LocalDate.optional() }).readonly();

export const CreditAllocation = z.object({
  documentId: RemoteId,                 // invoice for a credit note, bill for a vendor credit
  amount: MinorAmount,
  date: LocalDate.optional(),
}).readonly();
export const CreditNote = z.object({ ...DocumentBase, allocations: z.array(CreditAllocation).readonly() }).readonly();
export const VendorCredit = z.object({ ...DocumentBase, allocations: z.array(CreditAllocation).readonly() }).readonly();

// Write shapes: no RecordMeta, no status except draft or submit choice, no computed totals.
export const DocumentLineWrite = /* DocumentLine without id */;
const DocumentWriteBase = {
  number: z.string().optional(),
  contactId: RemoteId,
  issueDate: LocalDate,
  currency: CurrencyCode,               // required: an amount in minor units means nothing without it
  exchangeRate: Decimal.optional(),
  taxMode: TaxMode,
  lines: z.array(DocumentLineWrite).min(1).readonly(),
  reference: z.string().optional(),
  memo: z.string().optional(),
  post: z.boolean(),                    // false: create as draft; true: create posted (open). See createModes, section 8
};
export const InvoiceCreate = z.object({ ...DocumentWriteBase, dueDate: LocalDate.optional() }).readonly();
// BillCreate, CreditNoteCreate, VendorCreditCreate follow the same pattern.
```

## 6. Payments

```ts
export const PaymentStatus = z.enum(['posted', 'void']);
export const PaymentAllocation = z.object({
  documentType: z.enum(['invoice', 'credit_note', 'bill', 'vendor_credit', 'journal_entry']),
  documentId: RemoteId,
  amount: MinorAmount,                   // for journal_entry: negative when the entry is owed to the contact
}).readonly();

const PaymentBase = {
  ...RecordMeta,
  contactId: RemoteId,
  date: LocalDate,
  currency: CurrencyCode,
  exchangeRate: Decimal.optional(),
  amount: MinorAmount,
  accountId: RemoteId.optional(),        // deposit account (customer payment) or paying account (bill payment)
  status: PaymentStatus,
  reference: z.string().optional(),
  memo: z.string().optional(),
  allocations: z.array(PaymentAllocation).readonly(),
  unallocated: MinorAmount,
};
export const Payment = z.object(PaymentBase).readonly();       // from a customer; allocations to invoice, credit_note or journal_entry
export const BillPayment = z.object(PaymentBase).readonly();   // to a vendor; allocations to bill, vendor_credit or journal_entry
// PaymentCreate and BillPaymentCreate: no RecordMeta, status, unallocated. A refine checks allowed documentType
// per kind and that allocations do not exceed amount. Allocations to credit_note and vendor_credit count as negative:
// a credit used for a document pays part of it, so a payment of 0 may use a credit of 100 for an invoice of 100.
// A journal entry that moved the contact's receivable or payable can be paid too. Its amount is positive when the
// entry is owed by the contact, like an invoice or a bill, and negative when it is owed to the contact, like a
// credit; it counts with its own sign.
```

## 7. Journals and ledger lines

```ts
export const JournalLine = z.object({
  id: RemoteId.optional(),
  accountId: RemoteId,
  side: Side,
  amount: MinorAmount.positive(),        // without the tax
  description: z.string().optional(),
  contactId: RemoteId.optional(),
  taxRateId: RemoteId.optional(),
  taxAmount: MinorAmount.positive().optional(), // on top of amount, on the same side; absent when there is none
  tracking: z.array(TrackingRef).readonly(),
}).readonly();

export const JournalEntry = z.object({
  ...RecordMeta,
  number: z.string().optional(),
  date: LocalDate,
  currency: CurrencyCode,
  exchangeRate: Decimal.optional(),
  status: z.enum(['draft', 'posted', 'void']),
  memo: z.string().optional(),
  lines: z.array(JournalLine).readonly(),
}).readonly();
// JournalEntryCreate: no RecordMeta or status; post: boolean; at least two lines; a refine checks that debits with
// their tax equal credits with theirs, and that a line with a tax amount names its tax rate. A write that gives a tax
// rate and no tax amount leaves the tax to the accounting system.

// Read only. One posting to one account, from any source transaction. Used for computed reports and the general
// ledger. A connector synthesizes a stable id when the vendor has none (source id plus line index).
export const LedgerSource = z.enum([
  'invoice', 'credit_note', 'payment', 'bill', 'vendor_credit', 'bill_payment', 'journal_entry', 'bank_transaction',
  'other',
]);
export const LedgerLine = z.object({
  id: RemoteId,
  sourceType: LedgerSource,
  sourceId: RemoteId.optional(),
  date: LocalDate,
  accountId: RemoteId,
  side: Side,
  amount: MinorAmount.nonnegative(),     // in `currency`
  currency: CurrencyCode,
  homeAmount: MinorAmount.nonnegative(), // in the company's home currency
  description: z.string().optional(),
  contactId: RemoteId.optional(),
  tracking: z.array(TrackingRef).readonly(),
}).readonly();
```

## 8. Operations, queries, pages, capabilities

```ts
export const ObjectType = z.enum([
  'account', 'contact', 'item', 'tax_rate', 'tracking_category', 'tracking_option',
  'invoice', 'credit_note', 'payment', 'bill', 'vendor_credit', 'bill_payment', 'journal_entry', 'ledger_line',
]);
// Company info is a single record per connection: books.company.get().

export const Operation = z.enum(['list', 'get', 'create', 'update', 'void', 'delete', 'list_deleted']);

export const ListQuery = z.object({
  modifiedSince: Instant.optional(),
  cursor: z.string().min(1).optional(),
  pageSize: z.number().int().min(1).max(1000).optional(),   // a hint; connectors clamp to the vendor maximum
  includeArchived: z.boolean().optional(),                  // default false
}).readonly();

export const LedgerQuery = z.object({
  from: LocalDate,
  to: LocalDate,
  accountIds: z.array(RemoteId).readonly().optional(),
  cursor: z.string().min(1).optional(),
  pageSize: z.number().int().min(1).max(1000).optional(),
}).readonly();

// page(item) builds z.object({ items: z.array(item).readonly(), nextCursor: z.string().min(1).optional() }).

export const UpdateOptions = z.object({ expectedVersion: z.string().min(1).optional() }).readonly();
// update(id, changes, options): changes is the create schema made partial. A `lines` array, when given, replaces
// all lines. Connectors whose vendor needs a full record read, merge and write. The changes of an account, a contact
// or an item also take `status: RecordStatus.optional()`: `archived` archives the record and `active` brings it back.
// A record is created active. Whether a system can archive a type is the `update` of its `status` field capability.

export const DeletedRecord = z.object({ id: RemoteId, deletedAt: Instant.optional() }).readonly();

// One entry per field of the object, by its path in the unified type: "memo", "lines.discountPercent".
export const FieldCapability = z.object({
  read: z.boolean(),                                         // false: the field is never filled on read
  create: z.enum(['required', 'optional', 'unsupported']),
  update: z.enum(['optional', 'unsupported']),
  maxLength: z.number().int().positive().optional(),         // text fields, when there is a limit
  values: z.array(z.string()).readonly().optional(),         // enum fields, when only some values can be written
  excludes: z.array(z.string()).readonly().optional(),       // paths of fields beside it that cannot be written with it
  needs: z.array(z.string()).readonly().optional(),          // paths of fields beside it that a new record must have with it
  maxItems: z.number().int().positive().optional(),          // list fields, when there is a limit on the entries
  equals: z.string().min(1).optional(),                      // path of a top-level field whose value this one must have
}).readonly();

// Narrower entries for the records that have every value in `when`, for example the contacts that are vendors.
export const FieldCase = z.object({
  when: z.record(z.string(), z.union([z.string(), z.boolean()])),   // top-level field -> value
  fields: z.record(z.string(), FieldCapability),             // replace the object's entries of the same path
}).readonly();

export const ObjectCapabilities = z.object({
  operations: z.array(Operation).readonly(),
  fields: z.record(z.string(), FieldCapability),
  cases: z.array(FieldCase).readonly().optional(),           // none: every record has the same fields
  createModes: z.array(z.enum(['draft', 'posted'])).readonly(),   // empty for objects that have no `post`
  modifiedSince: z.enum(['reliable', 'best_effort', 'none']),
  deletedWithinDays: z.number().int().positive().optional(), // how far back list_deleted reaches, when limited
  optimisticConcurrency: z.boolean(),
}).readonly();

export const ReportKind = z.enum([
  'trial_balance', 'profit_and_loss', 'balance_sheet', 'general_ledger', 'aged_receivables', 'aged_payables',
]);
export const ReportCapabilities = z.object({
  basis: z.array(z.enum(['accrual', 'cash'])).readonly(),
  anyDay: z.boolean(),                                        // false: made for today only. Core sets it
}).readonly();

export const Capabilities = z.object({
  contactRoles: z.enum(['combined', 'separate']),             // can one contact be customer and vendor at once
  currencies: z.enum(['home_only', 'any']),
  objects: z.partialRecord(ObjectType, ObjectCapabilities),   // check the zod 4 name for a partial record
  reports: z.partialRecord(ReportKind, ReportCapabilities),
}).readonly();
```

What a host can rely on:

- `books.capabilities()` describes this one connection: what the accounting system, the customer's plan and the granted
  access allow together.
- Everything a host may need to know beforehand is a value in `Capabilities`. There are no free-text notes, and no
  behavior that a host can only learn from a connector's documentation. A difference between systems that
  `Capabilities` cannot express is a gap in this file, to be settled here first.
- Where what a record can hold depends on another of its values, `cases` says so. A record matches a case when each
  field in `when` has that value; the entries in the case's `fields` then replace the object's entries for that record,
  in the order of the cases. A case only narrows: it never allows what the object's entry refuses. Example: a system
  where a vendor keeps a billing address only, and only a vendor has an account number, lists both kinds of address and
  the account number for the object, with the cases `{ when: { isVendor: true }, fields: { 'addresses.kind': ... values
  ['billing'] } }` and `{ when: { isCustomer: true }, fields: { accountNumber: ... unsupported } }`.
- Where one field of an object rules out another of the same object, or needs it, `excludes` and `needs` say so. They
  name fields beside it: the same parent, such as `lines.quantity` for `lines.accountId`. They apply to each object
  that has the field set, such as each line on its own. A field it excludes is refused in a create and an update with
  the path of the excluded field. A field it needs is checked in a create only, and is refused at its own path when it
  is missing. Example: a system whose account lines hold no quantity, and whose item lines need one, gives
  `lines.accountId` the entry `excludes: ['lines.quantity']` and `lines.itemId` the entry `needs: ['lines.quantity']`.
- Where a list holds only so many entries, `maxItems` says how many. Where a field must have the value of a top-level
  field of the same record, `equals` names that field. Both are checked in a create and an update; a list with more
  entries, or a value that differs from the named field, is refused at the path of the field. Example: a system where a
  payment pays one document with its whole amount gives `allocations` the entry `maxItems: 1` and `allocations.amount`
  the entry `equals: 'amount'`. An update that changes only one of the two fields is checked by the connector, which
  knows the record.
- Core applies the cases a record matches before it checks a create, and before it checks an update whose changes have
  every field of `when`. An update that does not name them is checked against a case by the connector, which knows the
  record; it refuses with `unsupported` and the same paths core would give. A host that holds the record can match the
  cases itself beforehand.
- Core enforces the table before anything is sent. A call, field, value, create mode or currency outside it returns
  `unsupported`, with the path of each one in `issues`. Nothing the host sent is dropped or changed silently.
- A call inside the table never returns `unsupported`. It can still fail for what only the accounting system knows at
  that moment, with the other codes of section 9. When a plan or a permission was changed after the connection was
  made, the answer is `plan_restricted` or `permission_denied`, and a new `connect` brings the table up to date.

## 9. Errors and results

```ts
export const ErrorCode = z.enum([
  'validation_failed',        // the caller's input does not match the unified schema
  'unsupported',              // outside this connection's capabilities; `issues` names each part that is
  'config_invalid',           // the connector refuses the options; `issues` names each one that is wrong
  'auth_required',            // the user must sign in again
  'permission_denied',        // authorized, but the user's role or the granted scopes do not allow it
  'plan_restricted',          // the company's plan, or the host app's access tier, does not allow it
  'not_found',
  'conflict',                 // the record changed since expectedVersion was read
  'rejected',                 // refused for a business rule of the company's books; see `reason`
  'cursor_expired',           // the cursor can no longer be continued; start the list again
  'rate_limited',             // short-term limit; retryAfterMs when known
  'quota_exhausted',          // daily or monthly quota; retryAfterMs when known
  'unavailable',              // outage or network failure
  'timeout',
  'aborted',                  // the caller's abort signal fired
  'response_invalid',         // the accounting system sent something the connector does not understand
  'internal',                 // a bug in Billfold or a connector
]);

// Why a write was rejected, in accounting terms.
export const RejectionReason = z.enum([
  'period_closed', 'duplicate_number', 'duplicate_name', 'account_not_allowed', 'record_inactive', 'record_in_use',
  'record_locked', 'already_paid', 'over_allocated', 'tax_not_allowed', 'other',
]);

export const BillfoldError = z.object({
  code: ErrorCode,
  message: z.string().min(1),                // plain sentence, written by core, the same for every connector
  reason: RejectionReason.optional(),        // present when code is 'rejected'
  retryable: z.boolean(),
  retryAfterMs: z.number().int().nonnegative().optional(),
  operation: z.string().optional(),          // e.g. "invoice.create"
  issues: z.array(z.object({ path: z.string(), message: z.string() }).readonly()).readonly().optional(),
}).readonly();
```

An error never carries the accounting system's own status, code or text. A connector gives core a code, and where they
apply a reason, the paths of fields and a delay; core writes the message. A rejection that fits no reason is `other`,
and each one met in practice is a candidate for a new reason here.

`not_found` is for the record a call addresses by id: the `id` of get, update, void and delete. A write whose input
names a record that does not exist, such as the document of an allocation, is `rejected` (`other`), with an issue at
the field that names it (for example `allocations.0.documentId`), so the host knows which input was wrong.

`Result<T>` is defined in `architecture.md` section 7. Helpers `ok(value)` and `err(error)` live in `model/result.ts`.

## 10. Reports

Trees are flat lists: each row has a `depth`, so no type or function needs recursion.

```ts
export const ReportBasis = z.enum(['accrual', 'cash']);
export const ReportColumn = z.object({
  from: LocalDate.optional(), to: LocalDate.optional(), asOf: LocalDate.optional(),
}).readonly();

// The parts of a statement, the same for every connection, in this order. A host writes its own headings.
export const StatementSection = z.enum([
  'income', 'cost_of_sales', 'gross_profit', 'expense', 'operating_income', 'other_income', 'other_expense',
  'net_income',
  'asset', 'liability', 'equity', 'retained_earnings', 'current_year_earnings',
]);
export const StatementRow = z.object({
  kind: z.enum(['header', 'account', 'total']),
  section: StatementSection,
  depth: z.number().int().nonnegative(),
  accountId: RemoteId.optional(),             // absent on an 'account' row for an amount tied to no account
  accountName: z.string().optional(),
  accountType: AccountType.optional(),
  amounts: z.array(MinorAmount).readonly(),   // one per column; sign follows the statement's natural sign
}).readonly();

const ReportHead = { currency: CurrencyCode };

export const ProfitAndLoss = z.object({
  kind: z.literal('profit_and_loss'), ...ReportHead,
  from: LocalDate, to: LocalDate, basis: ReportBasis,
  columns: z.array(ReportColumn).readonly(), rows: z.array(StatementRow).readonly(),
  netIncome: z.array(MinorAmount).readonly(),
}).readonly();

export const BalanceSheet = z.object({
  kind: z.literal('balance_sheet'), ...ReportHead,
  asOf: LocalDate, basis: ReportBasis,
  columns: z.array(ReportColumn).readonly(), rows: z.array(StatementRow).readonly(),
  totalAssets: z.array(MinorAmount).readonly(),
  totalLiabilities: z.array(MinorAmount).readonly(),
  totalEquity: z.array(MinorAmount).readonly(),
}).readonly();

export const TrialBalance = z.object({
  kind: z.literal('trial_balance'), ...ReportHead,
  asOf: LocalDate, basis: ReportBasis,
  lines: z.array(z.object({
    accountId: RemoteId.optional(), accountCode: z.string().optional(), accountName: z.string(),
    debit: MinorAmount.nonnegative(), credit: MinorAmount.nonnegative(),
  }).readonly()).readonly(),
  totalDebit: MinorAmount, totalCredit: MinorAmount,
}).readonly();

export const GeneralLedger = z.object({
  kind: z.literal('general_ledger'), ...ReportHead,
  from: LocalDate, to: LocalDate,
  accounts: z.array(z.object({
    accountId: RemoteId, accountName: z.string(),
    opening: MinorAmount,                     // signed: debit balance positive
    lines: z.array(LedgerLine).readonly(),
    closing: MinorAmount,
  }).readonly()).readonly(),
}).readonly();

export const AgingBucket = z.object({
  fromDays: z.number().int(), toDays: z.number().int().optional(),
}).readonly();
// Default buckets: current (not yet due), 1-30, 31-60, 61-90, over 90 days past due.
export const AgedReport = z.object({
  kind: z.enum(['aged_receivables', 'aged_payables']), ...ReportHead,
  asOf: LocalDate,
  buckets: z.array(AgingBucket).readonly(),
  contacts: z.array(z.object({
    contactId: RemoteId.optional(), contactName: z.string(),
    amounts: z.array(MinorAmount).readonly(), total: MinorAmount,
  }).readonly()).readonly(),
  totals: z.array(MinorAmount).readonly(),
}).readonly();

export const ReportRequest = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('profit_and_loss'), from: LocalDate, to: LocalDate, basis: ReportBasis }),
  z.object({ kind: z.literal('balance_sheet'), asOf: LocalDate, basis: ReportBasis }),
  z.object({ kind: z.literal('trial_balance'), asOf: LocalDate, basis: ReportBasis }),
  z.object({ kind: z.literal('general_ledger'), from: LocalDate, to: LocalDate, accountIds: z.array(RemoteId).readonly().optional() }),
  z.object({ kind: z.literal('aged_receivables'), asOf: LocalDate }),
  z.object({ kind: z.literal('aged_payables'), asOf: LocalDate }),
]);
```

Report rules:

- Core lays out every statement, whether the amounts come from the vendor's report or from ledger lines. A connector
  that reads a vendor's report returns amounts per account, and core builds the sections and totals from them. The
  vendor's own headings, grouping and order never reach the host.
- When the vendor's report states a total, the connector passes it to core, and core compares. A difference returns
  `response_invalid`, never a wrong report.
- The default aging buckets are the same for every connection.

## 11. Options, sign-in and credentials

### 11.1 What a host sees

```ts
// One option of a connector, described so that a host can build one form for every connector.
export const ConfigField = z.object({
  key: z.string().regex(/^[a-z][A-Za-z0-9]*$/),
  label: z.string().min(1),                                  // as the vendor's own screens call it
  help: z.string().optional(),                               // where a person finds the value
  kind: z.enum(['text', 'secret', 'choice']),
  required: z.boolean(),
  choices: z.array(z.object({ value: z.string(), label: z.string() }).readonly()).readonly().optional(),
}).readonly();

export const Options = z.record(z.string(), z.string()).readonly();

export const LimitRule = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('rate'), scope: z.enum(['tenant', 'grant', 'app']), limit: z.number().int().positive(), windowMs: z.number().int().positive() }),
  z.object({ kind: z.literal('concurrency'), scope: z.enum(['tenant', 'grant', 'app']), limit: z.number().int().positive() }),
  z.object({ kind: z.literal('daily_quota'), scope: z.enum(['tenant', 'grant', 'app']), limit: z.number().int().positive() }),
]);

// Text that only Billfold reads. The host saves it and passes it back.
export const SavedCredentials = z.string().min(1).brand<'SavedCredentials'>();
export const SignInSession = z.string().min(1).brand<'SignInSession'>();

export const Company = z.object({ companyId: TenantId, name: z.string().optional() }).readonly();

export const StartedSignIn = z.object({ url: z.url(), session: SignInSession }).readonly();
export const FinishedSignIn = z.object({
  credentials: SavedCredentials,
  companies: z.array(Company).min(1).readonly(),
}).readonly();
```

`connect` and the sign-in functions take these as plain strings and check them, so a host can pass what it read from its
database as it is.

### 11.2 What is inside the text

These schemas are internal to core and connectors, so no host code can come to depend on them.

```ts
export const Credentials = z.object({
  accessToken: z.string().min(1),
  accessTokenExpiresAt: Instant,
  refreshToken: z.string().min(1).optional(),
  refreshTokenExpiresAt: Instant.optional(),
  scopes: z.array(z.string()).readonly().optional(),
  // Connector-owned values the connector needs for its calls.
  // The connector validates them with its own schema.
  attributes: z.record(z.string(), z.string()).readonly(),
}).readonly();

export const AdapterId = z.string().regex(/^[a-z0-9][a-z0-9.-]{0,39}$/).brand<'AdapterId'>();

export const Tenant = z.object({
  tenantId: TenantId,
  name: z.string().optional(),
  attributes: z.record(z.string(), z.string()).readonly(),   // connector-owned
}).readonly();

// Inside SavedCredentials.
export const CredentialsPayload = z.object({
  layout: z.literal(1),
  connectorId: ConnectorId,                    // the connector that signed in
  grantId: GrantId,                            // stays the same through every refresh
  access: z.enum(['read', 'read_write']),
  credentials: Credentials,
  tenants: z.array(Tenant).min(1).readonly(),  // what the sign-in reaches, with the connector's own attributes
}).readonly();

// Inside SignInSession.
export const SessionPayload = z.object({
  layout: z.literal(1),
  connectorId: ConnectorId,
  access: z.enum(['read', 'read_write']),
  redirectUri: z.url(),
  pkceVerifier: z.string().min(43).max(128).optional(),
  expiresAt: Instant,
}).readonly();
```

## 12. How this model changes

- The model describes accounting, not any system's API. A new version of a vendor's API changes a connector. It changes
  this file only when it brings an accounting concept worth having for every system.
- Adding an object, an optional field, an operation, a report or a capability is a minor release. `Capabilities` says
  which connections have it.
- Adding a value to an enum that a host reads, renaming, removing, or changing a meaning is a major release, because a
  host may handle every value of the enum.

## 13. What is not in version 1

Bank transactions and bank feeds, attachments, estimates and quotes, purchase orders, sales orders, expenses and
receipts, projects and time, employees and payroll, budgets, multiple books, consolidation across subsidiaries,
custom fields. Each is a later design decision, made in this file before any code.

Raw payloads of an accounting system are never passed through, in any version.
