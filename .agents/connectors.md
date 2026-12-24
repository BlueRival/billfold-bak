# Connector decisions

Per-vendor decisions made for version 1. The research behind them, with source URLs, is in `vendors/`. Every fact
below must be confirmed against the vendor's official docs before it is coded (AGENTS.md, "Read the vendor's
manual"). Items under "Unsettled" are settled by sandbox calls during that connector's milestone; until settled, the
feature that depends on one is reported as not done.

Each section names the connector's first adapter: the version, or set of versions, of the vendor's API it starts with
(`connector-contract.md` section 3).

Default limits below are starting values in each adapter. The `limits` argument of `connect` replaces them. Every option a connector needs is a
`ConfigField` (`connector-contract.md` section 1).

## 1. QuickBooks Online (`quickbooks`)

- Notes: `vendors/quickbooks.md`.
- The id `quickbooks` means QuickBooks Online. `quickbooks-desktop` is kept for the desktop product, which is a different
  system with its own connector if it is ever built. It is not planned.
- Auth: OAuth 2.0 authorization code. One company (realm) per sign-in. The realm id comes in the
  callback and is stored in `tenant.tenantId`. Refresh token rotates periodically: always store the one
  returned. Revoke endpoint exists.
- Environments: sandbox and production base URLs, chosen by a `choice` config field `environment`.
- Contacts: Customer and Vendor are separate entities. `contactRoles: separate`; ids composed as `customer:<id>`,
  `vendor:<id>`.
- Objects: Account, Customer, Vendor, Item, TaxCode/TaxRate (read), Class, Department (tracking, read), Invoice,
  CreditMemo, Payment, Bill, VendorCredit, BillPayment, JournalEntry.
- Kinds with no unified equivalent, left out of lists and `not_found` on `get` (decided on #7): Non-Posting accounts
  (any AccountType the account map does not name), and items of the types Category, Group, Bundle, Other Charge,
  Discount and any other type than Inventory, NonInventory and Service.
- Sync: queries filter on `MetaData.LastUpdatedTime` (`reliable`). Deletes from Change Data Capture, which reaches
  back 30 days: `deletedWithinDays: 30`.
- Settled 2026-12-20 by sandbox calls: an Account's shown `LastUpdatedTime` can be up to a second later than the time
  the filter compares. `>=` with the shown time leaves the account out; `=` and `>=` half a second earlier find it.
  Customer, Vendor, Item, Invoice, Bill, JournalEntry and Payment are found by `>=` with their shown time. Every list
  asks from one second before `modifiedSince` and drops the records shown as changed before it.
- Payments used for journal entries (decided on #7): a Payment or BillPayment line can link a JournalEntry. Settled by
  sandbox calls on 2026-12-20: the line's Amount is positive whichever way the entry moved the balance (a payment of 30
  for an entry charging the customer 50 and one crediting 20 left nothing unapplied). So the connector reads the linked
  entries (`select * from JournalEntry where Id in (...)`) and their accounts, and signs each allocation by the net of
  the entry's lines for that contact on Accounts Receivable (debit adds) or Accounts Payable (credit adds). An entry
  that cannot be read, or whose net for the contact is zero, makes the record `response_invalid`.
- `IN` lists (sandbox calls, 2026-12-20): the query page states no limit. The limit is the length of the URL, not
  the number of values: 500 ids (a URL of about 6,000 characters) are answered, 1,000 are refused with 400 and 2,000
  with 414. The connector asks for 100 ids at a time.
- Tax rates: a unified tax rate is a TaxCode, because lines and items name a TaxCode. Its `ratePercent` is the exact
  decimal sum of what each TaxRate of the code charges. The code that is not taxable (NON) is 0 percent.
  `appliesTo` says which of the sales and purchase rate lists have rates. A code is left out when it has no rates
  (TAX and the other pseudo codes), when its sales and purchase rates differ, when it names a rate that has no value,
  or when a rate is charged in a way that is not known. `modifiedSince` is `none`, because a change to a TaxRate does not change the code.
- Settled by sandbox calls on 2026-12-20: only `select * from TaxCode` with no filter answers with the pseudo codes
  TAX, NON and CustomSalesTax; any `WHERE` leaves them out. The TaxCode query ignores `MAXRESULTS`, so a list is one
  page. `where Active = false` answers with the inactive codes. `GET taxcode/NON` and `taxcode/TAX` answer fault
  2030, so a read of one code reads the list. An `IN` list naming NON or TAX answers fault 2090. Every rate list is
  an object `{TaxRateDetail: [...]}`.
- Compound taxes, settled in a Canadian sandbox company on 2026-12-24 (#144). A rate charged `TaxOnTax` is charged on
  the tax just before it, in the order of `TaxOrder`; one charged `TaxOnAmountPlusTax` on the amount and the tax just
  before it. Earlier taxes do not count: on an invoice of 100, 13 and 10 percent on the amount and then 5 percent on
  amount plus tax gave 5.50, which is 5 percent of 110. Each tax is rounded to the cent on the document.
- A document kept as `TaxInclusive` whose lines have no `TaxInclusiveAmt` is read as tax exclusive (#244). QuickBooks takes
  one: `Amount` is without tax there, and the tax is added to it (Canadian sandbox company, 2026-12-24).
- Unsettled until a company with such codes is available: whether the plain TaxCode query ever answers with
  inactive codes (the connector filters them by `Active` either way; the sandbox company has none, and a TaxCode
  cannot be made inactive through the API).
- Tax rates of lines and items: a line's `TaxCodeRef` is its `taxRateId`. On a US line it is TAX or NON, and TAX
  stands for the document's `TxnTaxDetail.TxnTaxCodeRef` (the XSD: the US model has "a single tax code for the entire
  transaction"); a TAX line of a document without one has no tax rate. An item's `SalesTaxCodeRef` and
  `PurchaseTaxCodeRef` are its side's `taxRateId`, apart from TAX. A US item names neither; one that is not `Taxable`
  has the sales tax rate NON. Journal lines carry `TaxCodeRef` only outside the US and Canada (the XSD). An account's
  `TaxCodeRef` is QuickBooks Desktop only (Product: QBW), so `taxRateId` is not read for accounts.
- Settled by sandbox calls on 2026-12-20 (a US company): lines name only TAX or NON; invoices and estimates carry
  `TxnTaxCodeRef` on most TAX documents; bills, expenses and vendor credits are all NON; journal lines, items and
  accounts carry no tax code. Of the sales lines of items that are not `Taxable`, 31 were NON and 7 TAX, so `Taxable`
  is the item's default, not a rule for its lines.
- Tax codes outside the US (sandbox companies in the UK and Canada, 2026-12-23, billfold#144 and #224): items, lines and
  journal lines name codes of the company's own list, by number, and there are no pseudo codes in it. A line without a
  tax code still comes back as NON, and is read without a tax rate; `GlobalTaxCalculation` on the document tells that it
  is not a US one. An item without a code has none; `SalesTaxIncluded`, which no US item has, tells the same. A UK
  reverse charge code holds the rates 20 and -20 for purchases and is read as 0 percent. A journal line with tax has the
  amount without tax in `Amount` and the tax in `TaxAmount` (#226), also
  when the entry was sent as tax inclusive.
- Concurrency: `SyncToken` maps to `version`; `optimisticConcurrency: true`. Updates are sparse updates.
- Reports: native trial balance, profit and loss and balance sheet, on the accrual and cash basis, and native aged
  receivables and payables for any day (AgedReceivables and AgedPayables with `report_date` and
  `aging_method=Report_Date`). The general ledger is computed. Ledger lines come from the General Ledger report (or
  TransactionList detail), which also serves the live cross-check of native against computed.
- The QuickBooks trial balance and balance sheet fold the net income of every earlier fiscal year into the retained
  earnings account. Both handlers read that income with a profit and loss from 1900-01-01 to the day before the
  fiscal year starts. The balance sheet handler splits it out as `retainedEarnings`, so it and the account's own
  balance come apart as the unified model has them. The trial balance handler moves it back to the income and
  expense accounts, so the trial balance covers every ledger line up to `asOf` with no close, as
  `architecture.md` section 6 has it, and an account that comes to zero is left out.
  The retained earnings account is the one with sub type `RetainedEarnings`; a company with none, or with more than
  one, gives `response_invalid`. A statement group the handler does not know that holds an account also gives
  `response_invalid`, so an amount is never dropped or placed with the wrong sign.
  The groups of the balance sheet depend on the country: those of the US, Canada and the UK are known (sandbox,
  2026-12-23, billfold#222). A company elsewhere may have others, and then its balance sheet gives `response_invalid`.
- Limits: 500 requests per minute per realm and 10 per second per realm. No concurrency limit is declared (see the
  sandbox calls below).
- First adapter: `v3-75` (`minorversion=75`, sent on every request). A later minor version is a new adapter when it
  changes anything the connector reads or writes.
- Settled by sandbox calls on 2026-12-20: a stale `SyncToken` answers 400 with Fault code 5010 (`conflict`); a missing
  object answers 400 with code 610 (`not_found`); `CompanyInfo.Country` is a two-letter code and `DefaultTimeZone` an
  IANA name. A 429 can carry a second, lower-case body form (`fault.error[].code` 3001).
- Deleted transactions: one cdc request per entity. An answer that may have been cut at the documented 1000 cap
  (totalCount above what it holds, or no totalCount and 1000 records) is refused with `response_invalid`, never passed
  on as complete.
- Settled by sandbox calls on 2026-12-20 (billfold#141): there is no concurrency limit below 12. Waves of 8 to 12
  parallel calls, each wave 3 seconds after the one before, were all answered 200. Waves sent back to back were
  refused with 429 (fault 3001, ThrottleExceeded) from the wave of 10 on: that is the limit of 10 per second, which
  explains the earlier reading of about 6 parallel calls. No 403 came back.
- Ledger lines: from the General Ledger report, accrual basis. Reports have no paging and an answer holds at most
  400,000 cells (Developer FAQ), so a page asks for the whole range left and halves the window while the answer is
  cut: it carries the notice of a cut, or holds 200,000 cells or more, since the FAQ does not say how cells are
  counted. A day still cut gives `response_invalid`. The cursor holds the next day and twice the window that fit. Tracking comes from the columns `klass_name` and `dept_name`, which the page names
  for class and location tracking. Sandbox, 2026-12-21: each cell holds the name and the `Id` of the Class or
  Department, and an empty name and id on a posting without one; the report answers a tracking column only while
  the company tracks it, leaving it out with no error otherwise; and it puts the columns in its own order, not the
  order asked for. So both are always asked for and read where present. The report has no
  posting id, so a line's id is built from transaction type, transaction id, account, side and amount, with a count
  for equal postings. The source type is read from the display text of the transaction type; any other text is
  `other`. The text depends on the country (sandbox, 2026-12-23, billfold#223): the UK has "Credit Note", "Supplier
  Credit", "Cheque" and "Bill Payment (Cheque)"; Canada has "Supplier Credit", "Cheque Expense" and "Bill Payment
  (Cheque)". Other countries and languages were not seen; a name not known gives `other`, with right amounts.
- Ledger amounts in several currencies (sandbox companies in the UK, Canada and the US, 2026-12-23, billfold#221): in
  a company with several currencies the columns `debt_amt` and `credit_amt` hold the amount in the currency of the
  transaction (`amount`), `currency` names it, and `debt_home_amt` and `credit_home_amt` hold the home amount
  (`homeAmount`), which adds up to zero over all lines. A company with one currency leaves those three out, with no
  error, and `debt_amt` and `credit_amt` are its home amounts. A line that exists in the home currency only, such as an
  exchange gain, is in the home currency, whatever currency its row names.
- Account writes (sandbox calls, 2026-12-20): every write sends a new `requestid`, so a retry returns the first answer
  and never writes twice; writes are `retrySafe`. Create sends Name and AccountType; `current_asset` is sent with the
  sub type `OtherCurrentAssets` and `inventory` with `Inventory`, so the account reads back as the type written.
  `fixed_asset` is sent with `OtherFixedAssets` and `equity` with `OwnersEquity` (sandbox, 2026-12-19): without a
  sub type, QuickBooks refuses a Fixed Asset (6000, "unable to parse") and gives an Equity account a sub type that a
  company may have only once (6000). The other types take Intuit's default, which the sandbox accepted for each.
  Update is a sparse update at the expected version, or at the SyncToken read just before it. `type` is written on
  create only: a sparse update that sends a type alone is answered 200 and ignored, and a type changes only with a
  sub type to match. `currency` is not writable (CurrencyRef is read only; on create it is ignored without an error).
  Fault 6240 (duplicate name) is `rejected`/`duplicate_name`; 6000 (business rule, for example a duplicate AcctNum or a
  parent of another type), 2180 (a colon in the name) and 2050 (text too long) are `rejected`/`other`.
- Account parents (sandbox calls, 2026-12-20, billfold#141): a sub-account whose type differs from its parent's is
  refused (6000), so a host must give the parent's type. A parent that is not there is refused with fault 2010
  ("invalid or unsupported property"), which names no field, so the connector reads the parent first and refuses
  one that is not there with `rejected`/`other` on `parentId`, with nothing sent. A sub-account is archived by a
  sparse update with Active false; QuickBooks then adds " (deleted)" to its name. The 2010 once seen when archiving a
  sub-account did not come back.
- Fault fields (#7 item 5): a refusal names its field in `element`, by the QuickBooks name (seen in the sandbox: Name,
  AcctNum, ParentRef.value, DisplayName, PrimaryEmailAddr). Each writable entity has a table from that name to the
  unified path, built from the same list that writes the body, and the error's `issues` carry that path. An element
  the table does not hold, or an empty one, gives no path. Address fields have no entry, because the element does not
  say which address of the list it was.
- Contact writes (sandbox calls, 2026-12-20): create posts a Customer when `isCustomer` is true, else a Vendor. name,
  companyName, firstName, lastName, email, phone and website are written on create and update (DisplayName, CompanyName,
  GivenName, FamilyName, PrimaryEmailAddr.Address, PrimaryPhone.FreeFormNumber, WebAddr.URI). Addresses are written on
  create only: a billing address as BillAddr, a shipping address as ShipAddr. A vendor has no ShipAddr and one sent is
  dropped without an error, so the connector refuses a vendor's shipping address, and a second address of one kind,
  with `unsupported` on `addresses.<n>.kind`. Update is a sparse update. Faults: 6240 (a name another customer, vendor
  or employee has) is `rejected`/`duplicate_name`; 2040 (a colon in the name) and 2210 (an email address without @ and
  a dot) are `rejected`/`other`. A stale SyncToken on a vendor answers 400 with an empty code and a message that starts
  with `StaleObjectError`; it is `conflict`.
- Contact fields settled by sandbox calls on 2026-12-20 (billfold#141): addresses stay create-only. An address sent
  on update replaces the whole address, with a new Id, even when it carries the old Id and one changed field; an
  address cannot be removed (`ShipAddr: null` is ignored and `{}` leaves the old Id and Line1). A vendor's AcctNum is
  `accountNumber`. A vendor's TaxIdentifier reads back masked (all but the last four characters are X), so it is not
  `taxNumber`: `taxNumber` is listed as not readable and is not written.
- The currency of a contact (sandbox companies in the US, the UK and Canada, 2026-12-23, billfold#225): CurrencyRef is
  honored on create, also for a currency the company has not used before; without it the contact gets the home
  currency. A company without multicurrency accepts its home currency only and refuses another with 6000. CurrencyRef on
  update is ignored without an error, so `currency` is create-only.

- Sandbox findings of 2026-12-19 (#7, #43, #45):
  - Change Data Capture leaves out a change made in the second `changedSince` names, so the connector sends it one
    second early.
  - A transaction delete does not check the SyncToken. The connector reads the record first, which also answers
    `not_found` (fault 610) before anything is sent. Transactions therefore have no optimistic concurrency on delete.
  - Without multicurrency, a transaction sent in another currency or at another rate is saved in the home currency
    with no rate and no error, and a rate of 1 reads back as nothing. Inspection lists the home currency only and
    `exchangeRate` as not writable.
  - A company over its plan's account limit answers fault -11283 on an account create.
  - `AccountingInfoPrefs` (class and location tracking) is sent only by companies on the Plus plan.
    It carries `ClassTrackingPerTxnLine` and `TrackDepartments` both, the one turned off as false (sandbox,
    2026-12-21), and the connector treats each on its own.
  - An invoice line sent without an item is saved with item 1. So a sales line requires an item, and the testkit
    gives line 1 an item when a line account cannot be written.
  - A document created with no tax code and zero tax reads back as tax mode `none`.
  - DocNumber and PaymentRefNum hold 21 characters; 22 is fault 6000 on a payment and 2050 on a document. PrivateNote
    holds 4000.
  - Fault 6270: an inventory item on a line dated before the item starts counting. Fault 6520: an inventory item line
    on a bill without a quantity. Fault 6430: an account of the wrong type for a payment (an expense account to
    deposit to, or to pay a check from). All three are `rejected`/`other`.
  - An item with a cost and no expense account is fault 6000 on a bill, so such an item has no purchase side.
  - A payment or bill payment line for more than the document still owes is cut to the balance with no error, and the
    rest is left unapplied. The connector reads each document's balance first and refuses `over_allocated`, counting
    earlier lines for the same document. A document that is not there (fault 610 on the read) is `rejected`
    (`other`) at `allocations.N.documentId` (#115, the rule in `unified-model.md` section 9).
  - A bill payment with no lines is fault 2020; the connector refuses it before sending.
  - A bill payment of PayType Check accepts a credit card account and stores it. The connector chooses PayType from
    the account's type: a credit card account pays by credit card, any other account by check.
  - Payments and bill payments are created posted. A line pays an invoice or a bill; credits, vendor credits and
    journal entries as allocations are not written yet (#19).

- Records a document write names, decided 2026-12-20 (#117):
  - Sandbox calls: an invoice or bill that names a customer, vendor, item or account that is not there is fault 2500
    ("Invalid Reference Id") and nothing is made. The fault names the field only for the item of a sales line; for
    the others its element is the record type ("Names element", "Accounts element", "Items element").
  - So before a document create, the adapter reads the contact and each distinct item and account the input names,
    once each, in field order. One not there (fault 610 on the read) is `rejected` (`other`) at its field
    (`contactId`, `lines.N.itemId`, `lines.N.accountId`) and nothing is sent. Any other failure of a read is
    answered as it is. Tax and tracking are not written, so they are not read.
  - Fault 2500 on any other write is `rejected` (`other`), not `internal`.

## 2. Xero (`xero`)

- Notes: `vendors/xero.md`.
- Auth: OAuth 2.0 authorization code with PKCE supported. One token reaches every organisation the user connected:
  several companies per sign-in. Tenants from the connections endpoint. Every call sends the `xero-tenant-id` header from
  the connection's tenant id. Refresh token rotates on every refresh (`every_refresh`).
- First adapter: `2.0` (path `api.xro/2.0`).
- Contacts: one Contact with customer and supplier flags: `contactRoles: combined`.
- Objects: Accounts, Contacts, Items, TaxRates (read), TrackingCategories with options (read), Invoices (ACCREC
  invoice, ACCPAY bill), CreditNotes (ACCRECCREDIT credit note, ACCPAYCREDIT vendor credit), Payments (split into
  Payment and BillPayment by invoice type), ManualJournals.
- Sync: `If-Modified-Since` header (`reliable` for the documented objects). Deleted and voided documents appear as
  statuses, so `listDeleted` for documents filters `DELETED` status by modified date; voided ones are updates.
- Concurrency: none: `optimisticConcurrency: false`.
- Reports: native trial balance, profit and loss and balance sheet. Aged receivables and payables are computed by
  core, decided 2026-12-20 (#93): `AgedReceivablesByContact` and `AgedPayablesByContact` require `contactID`, so a
  native report is one call per contact, and for a past day every contact, since which contacts had a balance then is
  not known; 600 contacts would take 10 minutes at 60 calls per minute. Core computes aging from the invoices, credit
  notes, payments and contacts (bills, vendor credits, bill payments), which take a few paged calls. Only the accrual
  basis is offered for them. The sign-in no longer asks for `accounting.reports.aged.read` or
  `accounting.reports.balancesheet.read`, since nothing reads those reports. Ledger lines from the Journals endpoint, which needs an Advanced plan
  partner tier: without it, inspection leaves `ledger_line` and the computed reports out of the capabilities.
- Limits: 60 per minute per tenant, 5 concurrent per tenant, 5,000 per day per tenant (declared), app-wide minute
  limit (declared).
- Reads, settled against the demo company on 2026-12-20:
  - `If-Modified-Since` is inclusive and counts whole seconds. The connector sends the floored second of
    `modifiedSince` and drops older records itself. Accounts, Contacts and Items take it; TaxRates and
    TrackingCategories do not, so they declare `modifiedSince: none`.
  - Only Contacts pages (`page`, `pageSize`, `pagination.pageCount`). Accounts, Items, TaxRates and TrackingCategories
    answer every record in one call.
  - TaxRates answers booleans and numbers, not the strings of the docs example. A tax rate's id is its `TaxType`.
  - `GET Contacts/{x}` and `Items/{x}` also resolve a contact number or an item code, so an id that is not a UUID
    answers `not_found` without a call.
  - Items name their accounts by code; the connector reads Accounts first to turn codes into ids. The purchase account
    of a tracked item is its `COGSAccountCode`.
  - An option of an archived tracking category is archived.
  - The token answer carries `scope`; inspection leaves out the record types whose scope was not granted.
- Documents (invoice, bill, credit note, vendor credit), decided 2026-12-20:
  - Each kind is read from its endpoint (`Invoices` or `CreditNotes`) with `where=Type=="<type>"` and `unitdp=4`. The
    Xero OpenAPI spec (`xero_accounting.yaml`) lists `unitdp` on all four document reads; the demo company accepts it on
    `CreditNotes` but holds only two-place amounts, so its effect there is unproven.
  - A read by id of a document of another kind answers `not_found`.
  - Statuses: `DRAFT` draft, `SUBMITTED` awaiting_approval, `AUTHORISED` open, `PAID` closed, `VOIDED` void. A `DELETED`
    document is left out of reads.
  - A void document reads with `balance` 0, since nothing is due on it and no credit is left to use (#132). Xero gave
    a voided invoice AmountDue 0 in a list and its total when read by id, and a voided bill the same (live run).
  - `exchangeRate` is `1 / CurrencyRate`, because Xero gives units of the document's currency per unit of the base
    currency. Amounts become minor units; an amount with more places than its currency has refuses the record.
  - Lists name a line's tracking option by its name only. When a line has no option id, one read of
    `TrackingCategories` with `includeArchived=true` gives the id, matched within the category ignoring case. A name
    that matches no option, or two, refuses the record (`response_invalid`).
  - Scopes: the document types need `accounting.invoices` and `accounting.settings`, because that tracking read needs
    `accounting.settings`. Without it they are left out of the capabilities, so no read fails on a scope the
    capabilities did not ask for (#83).
  - Credit allocations marked `IsDeleted` are left out.
  - `memo`, `createdAt` and `version` are not read; `lines.discountPercent` is read on sales only.
- Payments (payment, bill payment), decided 2026-12-20:
  - Each kind is read from `Payments` with `where=PaymentType=="<type>"`, one of the optimised filters on the
    payments page: `ACCRECPAYMENT` is a payment, `ACCPAYPAYMENT` a bill payment. A read by id of another type answers
    `not_found`.
  - Refunds of credit notes, overpayments and prepayments (the other payment types) have no unified equivalent and
    are left out.
  - The payment pays the one document named in `Invoice`, in full: one allocation of `Amount`, and `unallocated` 0.
    `contactId` and `currency` are the document's, because "Amount" is "in the currency of the Invoice".
  - `AUTHORISED` is posted and `DELETED` void. The demo company answered 20 `DELETED` payments in a plain list, so
    deleted payments are listed.
  - `exchangeRate` is `1 / CurrencyRate`, as for documents. `BankAmount` is not read.
  - `memo`, `createdAt` and `version` are not read.
  - Writes (#113): `PUT Payments` creates a posted payment; "Payments cannot be modified, only created and
    deleted". Void is `POST Payments/{id}` with `{"Status":"DELETED"}`, after a read so an unknown id answers
    `not_found`. There is no update and no delete.
  - A new payment pays one document with its whole amount: `allocations` has `maxItems: 1` and
    `allocations.amount` `equals: 'amount'`. `accountId` is required: without it Xero answers "You must specify an
    Account code or Account ID for the payment" (sandbox, 2026-12-20). `Reference` holds 4000 characters: 5,000 were
    refused with "The payment reference cannot be more than 4000 characters long" (sandbox, 2026-12-20).
  - Xero takes the contact and the currency from the document, so the create first reads the document from
    `Invoices/{id}`. A document of the other type counts as missing. A missing document is `rejected` (`other`) at
    `allocations.0.documentId`; another contact is `rejected` at `contactId`; another currency at `currency`; an
    amount over `AmountDue` is `rejected` (`over_allocated`) at `allocations.0.amount`. Xero refuses an amount over
    the outstanding amount with a validation error (sandbox, 2026-12-20), which the read turns into the unified
    reason. Nothing is sent until these pass.
  - Deleting a deleted payment is a validation error, `rejected` (sandbox, 2026-12-20).
- Manual journals (journal entry), decided 2026-12-20:
  - Read from `ManualJournals` with paging, which returns every line of each journal.
  - `DRAFT` is draft, `POSTED` posted and `VOIDED` void. `DELETED` ("A Deleted Draft ManualJournal") is left out;
    any other status is left out too.
  - A manual journal names no currency, so `currency` is the organisation's `BaseCurrency`, read once for each answer
    that holds a journal. Inferred, not proven: the ManualJournal schema has no currency field and no rate. The
    `Journals` endpoint, which would prove it, answered 401 `AuthorizationUnsuccessful` to the demo connection.
  - A positive `LineAmount` is a debit and a negative one a credit ("Debits are positive, credits are negative
    value"); the demo company's lines balance that way. A line with `LineAmount` 0, such as a blank line, is left
    out.
  - `memo` is `Narration`; `taxRateId` is `TaxType`, as for document lines. Tracking named by option name is turned
    into ids as for documents.
  - Not read: `number`, `exchangeRate`, `createdAt`, `version`, line ids and line contacts, which Xero does not give.
  - A write with lines sends LineAmountTypes, decided 2026-12-20 (#129): `Exclusive` when a line names a tax rate,
    with TaxType NONE on the lines that name none, else `NoTax`. Under the default, NoTax, Xero refused a taxed line
    and read OUTPUT back as NONE (live run). A draft sent Exclusive was accepted and kept each `LineAmount`, which is
    the amount posted to the account, as the unified line amount is (sandbox call).
  - Delete reads the journal first and answers its `not_found`, then posts Status DELETED. Xero answers the deleted
    draft, which reads as not found, so only that answer's `not_found` is success, as for documents (#131).
- Deleted records, decided 2026-12-20 (#85):
  - Invoices, bills, credit notes, vendor credits and manual journals list their deleted records. Each asks its list
    endpoint for `where=<type filter> AND Status=="DELETED"` (manual journals: `Status=="DELETED"`), with paging and
    `If-Modified-Since` set to `since`. `deletedAt` is `UpdatedDateUTC`.
  - Proven by calls to the demo company: a draft invoice, a draft vendor credit and a draft manual journal, each
    deleted by posting `Status` `DELETED`, came back with that status and an `UpdatedDateUTC` at the time of the
    delete; the filter with the header answered just those records; a read by id still answered 200.
  - No `deletedWithinDays`: Xero keeps deleted records and offers no hard delete of them (vendor note). Inferred from
    the docs, not proven over time.
  - Payments list no deleted records: a deleted payment is read as void.
  - Scopes: `journal_entry` needs `accounting.manualjournals` and `accounting.settings`, because every read also
    reads the Organisation.
- Native trial balance and profit and loss, decided 2026-12-20 (#87):
  - Both are read from `Reports/TrialBalance` and `Reports/ProfitAndLoss`, on both bases: `paymentsOnly=true` for
    cash. The profit and loss also sends `standardLayout=true`, so no custom layout changes its rows.
  - An account row is a `Row` whose first cell has an attribute with `Id` `account`; its `Value` is the AccountID.
    Rows without one (Gross Profit, Net Income, totals) are skipped. Empty cells are zero.
  - Trial balance: the balance is YTD Debit less YTD Credit. Xero folds the net income of every earlier fiscal year
    into retained earnings and resets income and expense at the fiscal year start, proven on the demo company
    (retained earnings equalled the earlier year's profit). The connector undoes this as QuickBooks does: it reads
    the profit and loss from 1970-01-01 to the day before `fiscalYearStart`, adds it back to each account and takes
    it out of the one `SystemAccount` `RETAINEDEARNINGS` account. Any other number of such accounts is
    `response_invalid`.
  - Profit and loss: shown as the statement reads, so the amount of an account of class `REVENUE` is turned to a
    credit. A period over 365 days is refused by Xero (400, ErrorNumber 10), so the connector reads it in windows of
    at most 365 days, in order, and adds them up.
  - Each report also reads the Organisation (home currency) and Accounts (classes, retained earnings), so each needs
    its report scope and `accounting.settings`; the trial balance also needs `accounting.reports.profitandloss` for
    the earlier years. `inspect` leaves out a report whose scopes were not granted.
  - The 1970-01-01 exception to the 365-day limit is not documented. It is confirmed by the live test
    `test/live/xero/reports.test.ts` (#89): on the demo company on 2026-12-20, the retained earnings of the
    balance sheet, read in one call from 1970-01-01, equalled the net income of the same years read in periods of
    365 days, and was not zero.
  - Unsettled: transactions dated before 1970 are not in the earlier years.
  - Currency gains, settled with calls on a UK demo company on 2026-12-23 (#88). Outside the US the profit and loss
    has one row, `FXGROUPID`, for the accounts with the `SystemAccount` `BANKCURRENCYGAIN`, `REALISEDCURRENCYGAIN`
    and `UNREALISEDCURRENCYGAIN`. It reads as an expense, so a gain is negative. The trial balance has a row for each
    of the three. The connector splits the row with the trial balance of the last day of the period and of the end of
    each financial year before it, less the one of the day before the period starts, and stops at a trial balance
    without rows, which is before the first transaction. In seven periods the parts came to the row to the cent. A
    difference of more than two minor units for each financial year is `response_invalid`; that allowance for
    rounding is a guess, no such difference was seen.
  - So a period with that row takes one more call for each financial year it touches, and the trial balance one more
    for each earlier year with transactions. The profit and loss needs `accounting.reports.trialbalance` too.
- Native balance sheet, decided 2026-12-20 (#91):
  - Xero's `Reports/BalanceSheet` is for the end of the month of the date given (reports page: "Returns a balance
    sheet for the end of the month of the specified date"), so it cannot answer for any day. The balance sheet is
    read from the same two calls as the trial balance: the trial balance of `asOf`, and the profit and loss from
    1970-01-01 to the day before `fiscalYearStart`.
  - Accounts of class `ASSET`, `LIABILITY` and `EQUITY` are the balances. The net income of earlier years comes out
    of the retained earnings account into `retainedEarnings`, so what was posted to that account itself stays as its
    balance, as QuickBooks does. `currentYearEarnings` is the credit balance of the `REVENUE` and `EXPENSE`
    accounts on the trial balance of the day, which Xero resets at the fiscal year start.
  - Proven on the demo company at 2026-12-31: the asset, liability and equity rows of the trial balance were those of
    the BalanceSheet report, and its income and expense rows came to its Current Year Earnings row.
  - It needs `accounting.reports.trialbalance`, `accounting.reports.profitandloss` and `accounting.settings`, not
    `accounting.reports.balancesheet`.
- Contact writes, decided 2026-12-20 (#98):
  - Create is `PUT Contacts`. Update is `POST Contacts/{id}`, after a read of the contact: a POST to an id that no
    contact has creates one (sandbox call: it answered 400 "Contact name cannot be empty"). Both answer the whole
    contact. Every write sends a new `Idempotency-Key`, so a retry never writes twice; writes are `retrySafe`.
  - Written: name, firstName, lastName, email, taxNumber, currency, accountNumber, phone (the DEFAULT phone, sent
    whole), status (`ContactStatus`), addresses. Limits from the contacts page: name, firstName, lastName and email
    255; taxNumber, accountNumber and phone 50; address lines 500, city and region 255, postalCode and country 50.
  - Roles: Xero sets IsCustomer and IsSupplier from the documents a contact is on ("Cannot be set via PUT or POST";
    a PUT with IsCustomer was dropped without an error). So `isCustomer` and `isVendor` are required on create with
    the one value `false`, and never updated. The website is read only: Xero dropped it without an error.
  - Addresses: kinds `billing` (POBOX) and `other` (STREET); DELIVERY "is not valid for Contacts", so `shipping` is
    not written. Xero merges an address field by field and an empty value clears a field, so both types are sent
    whole, empty where the unified address has none, and the list sent replaces the one there.
  - A name another active contact holds is refused with 400 "...already assigned to another contact...", read as
    `rejected`. The name of an archived contact is accepted on create and on update (sandbox calls).
  - Read back in the order of their kinds (billing, shipping, other), as the unified model says; Xero sends STREET
    before POBOX.
  - Status: a contact can be archived, never brought back, so `status` is written with the one value `archived`.
    Xero refuses any change to an archived contact: "Archived contacts cannot currently be edited via the API"
    (sandbox call), read as `rejected`.
  - An account number another contact holds, archived ones included, is refused: "The Account Number already exists"
    (sandbox call), read as `rejected`.
- Document writes (invoices, bills, credit notes, vendor credits), decided 2026-12-20 (#106):
  - Create is `PUT Invoices` or `PUT CreditNotes` with the Type of the kind; update is `POST {path}/{id}`, after a
    read of the document. Every write sends `unitdp=4` and a new `Idempotency-Key`; writes are `retrySafe`.
  - `post` true sends Status AUTHORISED, false sends DRAFT. Void posts Status VOIDED, after a read (Xero refuses
    VOIDED on a draft with 400 "Invoice not of valid status for modification", read as `rejected`). Delete posts
    Status DELETED after a read; Xero answers the deleted document, which reads as not found, so that answer is
    success. A document already deleted gives `not_found`.
  - Written: number (255), contactId, issueDate, dueDate, currency, exchangeRate (sent as CurrencyRate, foreign per
    base, so 1/exchangeRate), taxMode (LineAmountTypes Exclusive, Inclusive, NoTax), reference (255), lines:
    description (4000), item, accountId (AccountID), quantity, unitPrice, discountPercent (DiscountRate), amount,
    taxRateId (TaxType), taxAmount, tracking by category and option ids (Xero adds the names).
  - Under NoTax a line without a taxRateId sends TaxType NONE, decided 2026-12-20 (#128). Without it Xero applies the
    default tax type of the line's account and refuses it: "The TaxType code TAX002 cannot be used when Line Amount
    Types is set to NoTax" (live run). A draft with NONE on each line was accepted (sandbox call). The types page
    lists NONE as system defined in the Global, US, NZ and UK versions. On update the mode in effect is the change's,
    else the document's. Unsettled: the Australian version has no NONE (it has BASEXCLUDED); settle it with an
    Australian organisation under #88.
  - An item is sent by its code: Xero dropped `Item: {ItemID}` without an error and kept ItemCode (sandbox call). The
    connector reads each distinct item once (`GET Items/{id}`); an id no item has is `rejected` at
    `lines.N.itemId`.
  - Xero refuses an AUTHORISED invoice or bill without a DueDate (400 "The document DueDate field must be
    specified."). A field case cannot name `post` (cases name read fields only), so dueDate is required on create
    for invoices and bills, drafts included.
  - Discounts: ACCPAYCREDIT with a DiscountRate was refused (400 "The document total does not equal the sum of the
    lines."); the invoices page says discounts are for ACCREC only. Bills and vendor credits do not write
    `lines.discountPercent`. A posted ACCRECCREDIT with a DiscountRate was refused the same way, with and without
    TaxAmount and unitdp, while a draft kept it (sandbox calls, #130). Credit notes read `lines.discountPercent` and
    do not write it.
  - Not written: memo (Xero has no document memo the connector reads).
- Credit allocations, decided 2026-12-20 (#109):
  - Written on create only: Xero refuses an allocation in the create call ("You cannot create and allocate a credit
    note in a single call") and allocates only an AUTHORISED credit. `allocations`, `allocations.documentId` and
    `allocations.amount` are create-only; `allocations.date` is read only, because Xero sets it ("the latter of the
    invoice date and the credit note date"). A change of allocations is `unsupported`.
  - Allocations on a draft (`post` false) are `rejected` at `allocations` before any call.
  - A credit that has been allocated cannot be edited: Xero answers 400 "This document cannot be edited as it has a
    payment or credit note allocated to it" (live run, 2026-12-20). The classifier reads that message as `rejected`
    with reason `record_in_use`, which the client suite accepts for an update of a record that has allocations
    (#133).
  - Before anything is written, each document is read once (`GET Invoices/{id}`), as for payments: none of the
    kind (an invoice for a credit note, a bill for a vendor credit) is `rejected` at
    `allocations.N.documentId`; another contact at `contactId`; another currency at `currency`; more than a document
    still owes, after the earlier allocations to it, is `rejected` (`over_allocated`) at `allocations.N.amount`.
  - Then `PUT CreditNotes`, then one `PUT CreditNotes/{id}/Allocations` with `{Allocations:[{Amount, Invoice}]}`
    per allocation, in order, then a read of the credit for the answer. Allocations together over the credit's
    total are `rejected` (`over_allocated`) at `allocations`, checked once the total is known.
  - When an allocation fails or the total is exceeded, the allocations made are deleted
    (`DELETE CreditNotes/{id}/Allocations/{AllocationID}`, not `retrySafe`) and the credit is voided; the failure
    is answered. Xero refuses to void a credit that has an allocation (sandbox call: "This document cannot be edited
    as it has a payment or credit note allocated to it"), hence the order. When the undo fails, the credit stays and
    the operator log gets `credit_not_undone` with its id.
  - Sandbox, 2026-12-20: the allocation PUT answers each allocation with its `AllocationID` and a Date of year 1;
    the DELETE answers 200; the void after it answers VOIDED.
  - Unsettled: whether one PUT with several allocations is applied all or nothing, so one PUT per allocation is
    sent.
- Records a document write names, decided 2026-12-20 (#117):
  - Sandbox calls, each a draft `PUT Invoices`: an unknown `AccountID` is accepted and removed from the line with
    only a warning; an unknown `TrackingOptionID` is accepted and dropped with no warning; an unknown contact or
    `TaxType` is refused (ValidationException) without naming the field. `GET TaxRates/{unknown}` answers 404.
  - So before a document create or update, the adapter reads each distinct contact, account, tax rate (by its
    code) and tracking category the input names, once each, in field order. One not there, or a tracking option its
    category does not hold, is `rejected` (`other`) at its field (`contactId`, `lines.N.accountId`,
    `lines.N.taxRateId`, `lines.N.tracking.M.optionId`) and nothing is sent. Any other failure of a read is answered
    as it is. Items were already read for their codes.
- Manual journal writes, decided 2026-12-20 (#120):
  - From the manual: `PUT ManualJournals` creates, `POST ManualJournals/{id}` changes. `Narration` and at least two
    `JournalLines` are required; a line needs `LineAmount` (debit positive, credit negative) and an account; it may
    have `Description`, `TaxType` and at most 2 `Tracking` elements. `LineAmountTypes` defaults to `NoTax` and is not
    sent.
  - Sandbox calls: a line named by `AccountID` alone works; tracking named by category and option ids is kept. An
    unknown `AccountID` is accepted and the line kept with no account, so the accounts, tax rates and tracking a
    write names are read first, as for documents (#117). Unbalanced lines are refused (400 ValidationException).
    `Narration` holds 3990 characters, a line `Description` 3999.
  - Tax on a line (demo company, 2026-12-23, #226): the lines with their tax must come to 0, for a draft too. A
    `TaxAmount` that is sent is kept, also when it is not what the rate gives; without one Xero works it out. It has
    the sign of its line. Read with `LineAmountTypes` Inclusive, `LineAmount` holds the tax, and the connector takes it
    out, since a unified amount is without tax.
  - A draft and a posted journal can both be changed; the lines sent replace those there, and an element left out
    keeps its value. Status `VOIDED` works on a posted journal and `DELETED` on a draft; either the other way round
    answers 400 "The status ... cannot be applied to the document", which is passed on as `rejected`. A voided
    journal cannot be deleted.
  - A journal is in the organisation's base currency, so a create in any other currency is `rejected` (`other`) at
    `currency` and nothing is sent. `currency` cannot be changed.
  - `memo` is required (Narration). `number`, `exchangeRate` and line contacts stay unsupported.
  - Change, void and delete read the journal first; one not there or deleted is `not_found` and nothing is sent. A
    delete answers done for a journal already gone, as documents do.
- Unsettled: whether the refresh token's 60-day life slides on each use; Journals access by tier; Retry-After values; whether `includeArchived` returns archived
  or deleted tracking options; the effect of `unitdp` on `CreditNotes`.

## 3. Sage Intacct (`sage-intacct`)

- Notes: `vendors/sage-intacct-rest.md` (REST, the target), `vendors/sage-intacct.md` (legacy XML, reference only).
- API: the REST API only. The XML API is not used. First adapter: `v1`. The vendor says it supports an old version for two
  years after a new one.
- Auth: OAuth 2.0 authorization code. One company per sign-in; entity selection, when the company has
  multiple entities, is a tenant attribute. Client credentials grant comes later.
- Contacts: customers and vendors separate: `contactRoles: separate`.
- Objects: GL account, customer, vendor, item, AR invoice, AR adjustment (credit note), AR payment, AP bill, AP
  adjustment (vendor credit), AP payment, journal entry. Dimensions (department, location, class, project) map to
  tracking.
- Account classification: Intacct gives `accountType` (balance sheet or income statement), `normalBalance` and
  `closingType`. The mapping to the unified `AccountType` needs category data; until settled, accounts map to the
  coarsest correct type and the gap is listed.
- Sync: filter on `audit.modifiedDateTime` if the query service allows it (unsettled); otherwise `best_effort`.
- Reports: computed only.
- Limits: concurrency 4 per company (plan tier dependent), monthly transaction quota declared.
- Prerequisite: Intacct developer access and a sandbox company, which have cost and lead time. Milestone M7 is blocked
  until the owner arranges them.
- Unsettled: refresh token rotation and lifetime; whether `modifiedDateTime` is filterable; deleted records; the ledger
  line source (journal entry lines or a GL detail export); classification mapping.

## 4. Zoho Books (`zoho-books`)

- Notes: `vendors/zoho-books-platform.md`, `vendors/zoho-books-objects.md`.
- First adapter: `v3` (path `books/v3`).
- Auth: Zoho OAuth 2.0 authorization code. Accounts live in data centers; the callback's `accounts-server` (or the
  location parameter) picks the accounts and API domain, stored in `credentials.attributes`. One token reaches every
  organization of the user: several companies per sign-in, tenant id = `organization_id`, sent on every call. Refresh
  tokens do not rotate (`none`).
- Contacts: one contact with `contact_type` customer or vendor; a contact is one or the other, so `contactRoles:
  separate` in practice. Confirm in the milestone and record here.
- Objects: chart of accounts, contacts, items, taxes (read), reporting tags (tracking, read), invoices, credit notes,
  customer payments, bills, vendor credits, vendor payments, journals.
- Sync: `last_modified_time` filter where the list endpoint supports it (`best_effort`). No deleted-record feed.
- Reports: computed. Ledger lines from the account transactions endpoint per account.
- Limits: 100 per minute per organization, 5 concurrent, daily quota per plan (declared).
- Unsettled: maximum `per_page` for each list; whether rate-limit responses carry a delay; which lists support the
  modified filter.

## 5. FreshBooks (`freshbooks`)

- Notes: `vendors/freshbooks.md`.
- First adapter: `2023-09-25`. The vendor versions endpoints separately, by header, so the adapter is a set: that
  `x-api-version` for journal entries, `Api-Version: alpha` for aging, none elsewhere.
- Auth: OAuth 2.0 authorization code. One token per user reaching several businesses and accounts:
  several companies per sign-in. Accounting calls use the `accountId`; some calls use the `businessId`; ledger-style
  calls (chart of accounts, journal entries, financial reports) use the `business_uuid` from the identity call. All
  three are tenant attributes. Refresh token rotates on every refresh and only one is live (`every_refresh`).
- Contacts: clients (customers) and vendors are separate: `contactRoles: separate`.
- Objects: clients, items, taxes (read), invoices, credit notes, payments, bills, bill vendors, bill payments, journal
  entries where the API allows writes; expenses are out of scope for version 1. Accounts are read from the chart of
  accounts where the API exposes them.
- Sync: `updated_min` search filter (`best_effort`). Deletes via `vis_state` (deleted) on list with a filter.
- Reports: native profit and loss, balance sheet, trial balance, general ledger, aging (the aging API is labelled
  alpha). Company home currency and fiscal year start are not stated in the docs; settle in the milestone.
- Limits: not published. Start with 60 per minute and 4 concurrent per account, marked as a guess in a comment
  beside the value.
- Unsettled: rate limit numbers; access token lifetime; invoice status as integer or string; expense status values.

## 6. Oracle NetSuite (`netsuite`)

- Notes: `vendors/netsuite.md`.
- First adapter: `v1` (record service and query service).
- API: REST web services for records, SuiteQL (through the REST query endpoint) for lists, ledger lines and deleted
  records.
- Auth: OAuth 2.0 authorization code, account-specific hosts built from the account id (a tenant attribute).
  one company per sign-in. Machine to machine (JWT bearer) comes later.
- Contacts: customers and vendors separate: `contactRoles: separate`.
- Objects: account, customer, vendor, item (read), sales tax item (read), classification, department, location
  (tracking, read), invoice, credit memo, customer payment, vendor bill, vendor credit, vendor payment, journal entry.
- Sync: `lastModifiedDate` via SuiteQL (`reliable` if confirmed). Deletes from the `DeletedRecord` table via SuiteQL.
- Reports: computed. Ledger lines from SuiteQL over transaction accounting lines.
- Limits: concurrency 2 per account by default (license dependent; `limits` can replace it).
- Unsettled: transaction status codes and their mapping; filtering on `lastModifiedDate`; SuiteQL table and column
  names for ledger lines; refresh behavior for confidential clients; idempotency support for writes.

## 7. Candidates after version 1

Each candidate gets research notes in `vendors/` and a section here before its connector is planned. Sources found so
far, to be confirmed in that research:

- Sage Accounting: researched, see section 7.5.
- Microsoft Dynamics 365 Business Central: researched, see section 7.1.
- MYOB Business: researched, see section 7.2.
- FreeAgent: researched, see section 7.3.
- Exact Online: researched, see section 7.4.

### 7.1 Microsoft Dynamics 365 Business Central (`business-central`)

- Notes: `vendors/business-central.md`.
- First adapter: `v2.0`, the standard API (`/api/v2.0`). Microsoft updates it monthly without a new version number.
- API: OData v4 over REST, JSON. Host `https://api.businesscentral.dynamics.com/v2.0/{tenant}/{environment}/api/v2.0`.
  Every object call names a company: `companies({companyId})/...`.
- Auth: OAuth 2.0 through Microsoft Entra ID, scope `https://api.businesscentral.dynamics.com/.default`. Authorization
  code first: one sign-in reaches every environment and company the user can open, so several companies per sign-in.
  The Entra tenant id, the environment name and the company id are tenant attributes. Client credentials
  (service-to-service) comes later; it also needs the app to be enabled inside Business Central by an admin.
- Contacts: customers and vendors are separate objects: `contactRoles: separate`.
- Objects: company information, accounting periods (read), accounts (read only: the API has no create or update),
  customers, vendors, items, tax groups and tax areas, sales invoices, sales credit memos, purchase invoices,
  purchase credit memos, customer payments and vendor payments (lines of payment journals, applied to one invoice
  each), journals and journal lines, general ledger entries (read), bank accounts, currencies, exchange rates (read),
  dimensions (read, the tracking concept), document attachments. A document is created as a draft and posted with
  its `post` action.
- Sync: `$filter` on `lastModifiedDateTime` (`best_effort`, until a sandbox shows it is complete). Polling has no
  deleted-record feed; deletes are known only from webhook notifications.
- Reports: native trial balance, balance sheet, income statement, cash flow statement, aged receivables and aged
  payables. General ledger from general ledger entries.
- Limits: 5 concurrent requests and 6000 requests per 5-minute sliding window, per user; page size at most 20,000.
  Clients must handle 429, 503 and 504.
- Sandbox access, for the owner: a sandbox needs a Business Central tenant. The docs name a 30-day trial tenant
  (cost, limits and lead time not stated) and a Partner Sandbox license (needs a Microsoft partner id and at least
  five users, paid monthly, price not stated, does not expire). Every paid subscription also includes three sandbox
  environments. Lead time is not stated; the docs advise waiting 24 hours after a trial sign-up before load tests.
- Unsettled: access token lifetime; default page size and the next-link field; how a report takes its date filter;
  account sub-category values; payment application to credit memos and partial application; the HTTP status of a
  stale `If-Match`; the error body shape; whether bank transactions are reachable through the standard API.

### 7.2 MYOB Business (`myob`)

- Notes: `vendors/myob.md`.
- First adapter: `v2`, chosen by the `x-myobapi-version` header. Cloud host `https://api.myob.com/accountright`; the
  desktop and network hosts of AccountRight are out of scope.
- Markets: Australia and New Zealand. Each company file has a two-letter country.
- Auth: OAuth 2.0 authorization code at `secure.myob.com`, with granular scopes (`sme-general-ledger`, `sme-sales`,
  `sme-purchases`, `sme-banking`, `sme-contacts-customer`, `sme-contacts-supplier` and others). The redirect returns a
  `businessId` that names the company file in every path: one company per sign-in. Every call also sends the app's
  `x-myobapi-key`. Whether the company file credentials header (`x-myobapi-cftoken`) is still needed for MYOB Business
  files is unsettled.
- Contacts: customers and suppliers are separate objects: `contactRoles: separate`.
- Objects: accounts, customers, suppliers, items, tax codes (read only for MYOB Business files), sales invoices (credit
  notes are invoices with status `Credit`), credit settlements and refunds, bills (debits are bills with status
  `Debit`), debit settlements and refunds, customer payments, supplier payments, general journals, spend money and
  receive money, bank feed statement lines (read), currencies (read, one current rate each, no history), jobs and
  categories (the tracking concepts), attachments on spend money and item bills. The combined `/Sale/Invoice` and
  `/Purchase/Bill` endpoints only read; writes go through the per-layout endpoints, which are unsettled.
- Sync: `$filter` on `LastModified` where the object has it (`best_effort`). No deleted-record feed for objects; the
  journal transaction history report marks deleted journals (`OperationType` `Deleted`).
- Reports: native balance sheet and profit and loss (cash or accrual basis). Trial balance from the account register
  (monthly activity per account). Aged receivables and payables are computed from open invoices and bills. General
  ledger from the journal transaction history.
- Limits: a daily and a per-second limit per API key, answered with HTTP 403 and `RateLimitError`, not 429. The numbers
  are shown only after an app is registered. Start with 5 per second and 4 concurrent, marked as a guess in a comment
  beside the value. Page size at most 1000 (5000 for contacts and the account register).
- Sandbox access, for the owner: needs a paid developer program membership: Developer Access is $110 a month (GST
  included; currency not stated, the program is Australian) and includes a shared sandbox company file. MYOB sends the
  sandbox invitation after the API access request; lead time is not stated.
- Unsettled: rate limit numbers; access and refresh token lifetimes (the docs show 1200 seconds as an example); the
  per-layout invoice and bill endpoints for writes; the `LastModified` filter on each object; account type values;
  base currency (not on any settings page read); the 2026 scope changes and re-consent dates; attachment size limits.

### 7.3 FreeAgent (`freeagent`)

- Notes: `vendors/freeagent.md`.
- First adapter: `v2`, the path version, with the `X-Api-Version` date header pinned to the date the adapter was
  written. A new header date that breaks the mapping is a new adapter.
- Markets: UK, US and a "universal" company type. Each company has one base currency.
- Auth: OAuth 2.0 authorization code at `api.freeagent.com/v2/approve_app`, token at `/v2/token_endpoint` with HTTP
  Basic client credentials. Access token one hour; each refresh returns a new refresh token. There are no scopes: the
  signed-in user's access level (0 to 8) decides what the app can do. Reports and journals need level 7, so the
  connector needs a user with tax and accounting access for full use.
- Tenancy: one token reaches the signed-in user's company only. The Accountancy Practice API (one practice token,
  each client chosen by the `X-Subdomain` header) is a separate app type and out of scope for the first adapter.
- Ids: every object's id is its URL; references between objects are URLs. Categories (the chart of accounts) are
  addressed by nominal code.
- Contacts: one object; customer or supplier is not a field, only a list filter. `contactRoles: combined`, with the
  role derived from use.
- Objects: categories (accounts), contacts, price list items, invoices (status changes only through transition
  endpoints), credit notes, bills, journal sets (credits are negative debit values), bank accounts, bank transactions,
  bank transaction explanations, projects and tracking groups (read only), attachments. Invoice receipts and bill
  payments are bank transaction explanations that point at the invoice or bill (`paid_invoice`, `paid_bill`); there
  is no payment object. Sales tax rates live on the company, not in a list.
- Sync: `updated_since` on contacts, invoices, credit notes, bills, explanations, bank transactions and journal sets
  (`best_effort`). Categories, price list items and projects have no filter and are read whole. No deleted-record
  feed and no webhooks.
- Reports: native trial balance, balance sheet (as at a date, values rounded to whole units) and profit and loss.
  General ledger from the accounting transactions endpoint. Aged receivables and payables are computed from open
  invoices and bills.
- Limits: 120 requests a minute and 3600 an hour per user, 15 token refreshes a minute; HTTP 429 with `Retry-After`.
  Page size at most 100.
- Sandbox access, for the owner: free. Sign up for a temporary company at the sandbox host, finish the company setup
  stages, and register an app in the developer dashboard. No lead time is stated. API use is free under the API terms.
- Unsettled: the error body shape and status list; the refresh token lifetime (the docs show only a sample value);
  whether balance sheet rounding loses precision the unified report needs; the full sales tax registration status
  values; whether the `X-Api-Version` header must be sent from the start.

### 7.4 Exact Online (`exact-online`)

- Notes: `vendors/exact-online.md`. The resource pages at `start.exactonline.nl/docs` were read directly. Exact's
  support knowledge base, which holds auth, limits and app registration, renders only with a browser; facts from it
  are marked `[KB-x]` in the notes and are unconfirmed.
- First adapter: `v1`, the `/api/v1/` path.
- Tenancy: every object path names a division (`/api/v1/{division}/...`). One sign-in can reach several divisions;
  the current one comes from `/api/v1/current/Me`. The connector treats the division as a tenant attribute, one company
  per handle. The country host is also a tenant attribute.
- Contacts: CRM accounts carry customer and supplier flags on one record: `contactRoles: combined`.
- Objects: GL accounts and classifications, CRM accounts, items, VAT codes, sales invoices (the order-style invoice)
  and sales entries (the posted ledger entry), purchase entries (bills), general journal entries, bank and cash
  entries, receivables and payables (open items), exchange rates, documents with attachments, projects, cost centers
  and cost units.
- Sync: the Sync endpoints return rows changed after a `Timestamp`, 1000 rows a page, and `SyncDeleted` lists
  deleted rows. Sync is `reliable` for objects that have a Sync endpoint and `best_effort` for the rest. A division
  move resets timestamps and needs a full resync.
- Reports: native profit and loss overview, balance by classification, aged receivables and payables lists. Trial
  balance from `FinancialReportingBalance`. General ledger from transaction lines.
- Limits: page size 60 on ordinary endpoints, 1000 on Bulk and Sync. Minutely and daily limits per company with
  `X-RateLimit-*` headers and HTTP 429 are in the knowledge base only; the numbers are not confirmed.
- Sandbox access, for the owner: needs app registration in the Exact App Center. Exact's pages read state no test
  company, cost or lead time. The candidate list noted earlier that registration needs a paid developer
  subscription; that page was not re-read for this note.
- Unsettled: OAuth authorize and token URLs and the host per country; token lifetimes (the knowledge base excerpt
  says 600 seconds access, 30 days refresh, with rotation); rate limit numbers; the error body; the date format; how
  a payment is applied to an invoice; webhook topics and payload; attachment size limit; sandbox cost and lead time.
  These need the knowledge base read in a browser, or a sandbox call.

### 7.5 Sage Accounting (`sage-accounting`)

- Notes: `vendors/sage-accounting.md`. A different product from Sage Intacct (section 3).
- First adapter: `v3.1`, the path version. Host `https://api.accounting.sage.com/v3.1`.
- Markets: Canada, United Kingdom and Ireland. Not the US.
- Auth: OAuth 2.0 authorization code. Access token five minutes; the refresh token lives 31 days and rotates on every
  refresh (`every_refresh`). Scope `full_access`, or `readonly`.
- Tenancy: one sign-in reaches every business of the user. The business id is a tenant attribute and is sent in the
  `X-Business` header on every call; without it the vendor picks a business.
- Contacts: one record with customer and vendor types: `contactRoles: combined`.
- Objects: ledger accounts, contacts, sales invoices, sales credit notes, purchase invoices, purchase credit notes,
  contact payments and refunds, allocations, journals (create and delete, no update), tax rates, financial settings.
  A line's tax amount is computed by the caller, so the connector computes it from the tax rate.
- Sync: `updated_or_created_since` on every list. `deleted_since` covers contacts, documents, payments and journals, not
  accounts and tax rates. `best_effort` until a trial business shows it is complete.
- Reports: native trial balance. General ledger from ledger entries. Core computes the others.
- Limits: 1,296,000 requests a day and 150 at the same time, per app. Page size at most 200. A page past the end repeats
  the last page: the loop ends on `$next`.
- Create with a key: `idempotency_id`, honored for 7 days (#183).
- Sandbox access, for the owner: there is no sandbox. A 30-day trial business (United Kingdom only), extended by 12
  months through a form, and an app in the developer site. The cost is not stated.
- Unsettled: account type values and their mapping to classes; the headers of a 429; whether the base currency can
  change; how a deleted ledger entry shows in a sync; whether purchase documents can be drafts; the sign of credit note
  amounts; exchange rate direction (`exchange_rate` and `inverse_exchange_rate`).
