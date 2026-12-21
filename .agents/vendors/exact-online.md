# Exact Online API (fact sheet)

Legend. [R] = read on an official resource page (start.exactonline.nl/docs). [KB-x] = Exact support knowledge base text seen only as an excerpt in a web search result; the KB page itself did not render for automated fetch (shows "Loading" and "CSS Error"), so not confirmed on the page. Resource page base for [R]: https://start.exactonline.nl/docs/HlpRestAPIResourcesDetails.aspx?name=<Name>

## Still not stated in official sources

- NOT STATED IN DOCS (pages checked: HlpRestAPIResources.aspx, 40+ resource pages): base URL per country (nl, be, de, co.uk, com), markets.
- NOT STATED IN DOCS (pages checked: HlpRestAPIResources.aspx, SystemSystemMe): API version label beyond "v1" in the URI path; OData version.
- NOT STATED IN DOCS (pages checked: index, WebhooksWebhookSubscriptions; KB not fetchable): OAuth authorize and token URLs, scopes, revoke endpoint.
- NOT STATED IN DOCS (pages checked: index; KB not fetchable): app registration steps, App Center review, fees, test or sandbox company (how, cost, lead time).
- NOT STATED IN DOCS (pages checked: resource pages; KB not fetchable): the numeric minutely and daily limits.
- NOT STATED IN DOCS (pages checked: resource pages): error status codes and error body shape.
- NOT STATED IN DOCS (pages checked: resource pages): the /Date(...)/ format, money precision, decimal rules.
- NOT STATED IN DOCS (pages checked: WebhooksWebhookSubscriptions): full topic list, payload format, retry behavior, subscription validation.
- NOT STATED IN DOCS (pages checked: DocumentAttachments): attachment size limit.
- NOT STATED IN DOCS (pages checked: SyncDeleted, SyncFinancialTransactionLines): page size on each sync page (index says 1000).
- NOT STATED IN DOCS (pages checked: index): whether $select is required; whether $top/$skip/$skiptoken/__next are described.
- NOT STATED IN DOCS (pages checked: index): official SDKs.
- NOT STATED IN DOCS (pages checked: SalesInvoices, SalesEntries): a separate credit note endpoint (credit notes are Type values).
- NOT STATED IN DOCS (pages checked: CashflowReceivables, CashflowPayments, BankEntryLines): the procedure for applying a payment to an invoice.
- NOT STATED IN DOCS (pages checked: Divisions, FinancialFinancialPeriods): a financial-year property on the division itself (years come from FinancialPeriods).
- Not fetched (time box): Costcenters, Costunits, SalesInvoiceLines, SalesEntryLines, PurchaseEntryLines, CRMContacts, CRMAddresses, SystemSystemAllDivisions, FinancialGLSchemes pages. Only their index entries were read.

## Where the facts come from

Exact's official REST resource pages and index at start.exactonline.nl/docs; general topics (limits, tokens, webhooks) only as Exact KB excerpts seen in search results.

## 1. Product and API identity

- URI shape is /api/v1/{division}/<area>/<Resource>. [R index]
- Version in path is v1. [R index]
- "Almost all of the Exact Online REST API resource URIs require a Division parameter." [R index]
- Style: properties typed Edm.* (Edm.Guid, Edm.Int32, Edm.DateTime, Edm.Double). OData version NOT STATED IN DOCS (pages checked: index, SystemSystemMe).
- Base URL per country: NOT STATED IN DOCS (pages checked: index, all resource pages). Docs host seen: start.exactonline.nl.
- Markets: resources mention legislation-specific fields: Spain (withholding tax), France (SIRET, VATSystem), Germany (DATEV, ProcessNumber), Belgium (Belcotax, VAT return), Netherlands/Denmark (SBI code). [R GLAccounts, SalesEntries, Divisions, PurchaseEntries]
- Packages named on pages: Accounting, Accountancy, Accountancy Premium, Manufacturing, Professional Services, Wholesale & Distribution. [R Items, SalesInvoices]
- Language header: CustomDescriptionLanguage (examples NL, FR-BE, NL-BE) returns language-specific descriptions. [R GLAccounts, GLClassifications, Items]

## 2. Developer access

- NOT STATED IN DOCS (pages checked: index, WebhooksWebhookSubscriptions; KB root and API-limits article did not render): app registration, App Center, test company, cost, lead time, approval, fees.
- An "Exact Online App Center Terms and Conditions of Use" PDF exists (https://files.exact.com/static/downloads/terms-and-conditions/2018/Exact-Exact-Online-App-Center-Terms-and-Conditions-of-Use-October-2018.pdf). Not read.

## 3. Authentication

- OAuth endpoints and scopes: NOT STATED IN DOCS (pages checked: index; KB step pages did not render).
- Each resource page names a "Scope" label (not an OAuth scope string): e.g. Financial generalledgers (GLAccounts, Journals, GLClassifications), Financial accounting (SalesEntries, PurchaseEntries, BankEntries, TransactionLines, ReportingBalance), Financial receivables, Financial payables, Financial currencies (ExchangeRates), Financial cashflow (Payments), Crm accounts, Logistics items, Sales invoices, Organization documents, Organization administration (Divisions, Webhooks, Sync/Deleted, SyncTimestamp), projects. [R each page]
- SystemSystemMe has no scope ("-"). [R SystemSystemMe]
- [KB-x, token step 4 excerpt] Token response shows expires_in: 600, i.e. access token 600 seconds.
- [KB-x] A refresh is allowed only after 570 seconds of the 600 have passed (seen only in a forum quote of the KB; unconfirmed).
- [KB-x] "Starting July 2021, refresh tokens will only be valid for 30 days." After that a new authorization code flow is needed.
- [KB-x] A new refresh token is returned on refresh and "Your old refresh token is no longer valid." (rotation).
- Revoke: NOT STATED IN DOCS (pages checked: none readable).

## 4. Tenancy

- Divisions the granting user can access: GET /api/v1/{division}/system/Divisions. Only divisions per the user's "Companies: Access rights"; accountants also see their clients' divisions. [R Divisions]
- Full list on the license: /api/v1/{division}/system/AllDivisions. [R index]
- Current division: GET /api/v1/current/Me, field CurrentDivision (Int32) "use this number in the URL". Example /api/v1/current/Me?$select=CurrentDivision. [R index, SystemSystemMe]
- Me also returns AccountingDivision, DivisionCustomerName, DivisionCustomerVatNumber, Language, LanguageCode, Legislation (Int64), ServerTime, ServerUtcOffset (seconds), UserID, Email. No scope needed. [R SystemSystemMe]
- Divisions: Code (Int32 key), Status (0 Inactive, 1 Active, 2 Archived), BlockingStatus (0..6), Current (Boolean), Currency (String, "Default currency"), Country, Legislation, StartDate, ArchiveDate, VATNumber, IsMainDivision, IsDossierDivision, IsPracticeDivision, IsHRDivision. Methods GET, DELETE. [R Divisions]
- "One token to one or many divisions": NOT STATED IN DOCS beyond the above (pages checked: Divisions, Me, index).
- DivisionMoveDate: when a division moves to another database, timestamps reset and all data must be resynced. [R Divisions, SyncDeleted]

## 5. Rate limits

- Numbers: NOT STATED IN DOCS (pages checked: resource pages, index).
- [KB-x, API limits article] Calls with a division in the URL return X-RateLimit-Minutely-Limit and X-RateLimit-Minutely-Remaining (per company, per minute).
- [KB-x] Daily headers: X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset; reset is UTC epoch milliseconds.
- [KB-x] Over the limit gives HTTP 429.
- [KB-x] "These limits are applied to both types of Exact Online API calls" (XML webservice and REST).
- Index links to a support article on "REST restrictions": https://support.exactonline.com/community/s/knowledge-base#All-All-DNO-Content-rest-restrictions (did not render).

## 6. Pagination, filtering, incremental sync

- Most endpoints return 60 items per page; bulk and sync endpoints 1000. "It is recommended to use the sync endpoints where possible." [R index]
- [KB-x] Same: 60 for REST, up to 1,000 for bulk or sync GET.
- __next, $skiptoken, $select requirement: NOT STATED IN DOCS (pages checked: index, BulkFinancialTransactionLines says no required $select is mentioned).
- $filter: only fields marked filterable can be filtered; key fields accept two filter syntaxes. [R BulkFinancialTransactionLines, Items]
- FinancialYear and FinancialPeriod can only be used together in a filter on bulk TransactionLines. [R Bulk TransactionLines]
- CRM Accounts.Code is a fixed 18-character string with leading spaces; filters must include the spaces. [R CRMAccounts]
- Sync endpoints (/api/v1/{division}/sync/...): row versioning. Keep the highest Timestamp (Int64) and send it next time. Accept only Timestamp as filter. Timestamp has no relation to date or time. [R SyncDeleted, Sync TransactionLines]
- First sync: filter timestamp greater than 1, or use SyncTimestamp. [R SyncDeleted, Sync TransactionLines]
- SyncTimestamp: GET /api/v1/{division}/read/sync/Sync/SyncTimestamp. Needs both modified (DateTime) and endPoint; returns TimeStampAsBigInt for first record with Modified >= given. Example modified=datetime'2022-01-01'&endPoint='QuotationHeaders'. [R SyncTimestamp]
- Sync/Deleted: GET /api/v1/{division}/sync/Deleted. Fields Timestamp, DeletedBy, DeletedDate, Division, EntityKey, EntityType, ID. EntityType codes include 1 TransactionLines, 2 Accounts, 3 Addresses, 5 Contacts, 6 Documents, 7 GLAccounts, 9 Items, 13 SalesInvoices, 21 Projects, 60 PurchaseEntries, 61 PurchaseEntryLines, 62 SalesEntries, 63 SalesEntryLines, 64 BankEntries. Deletion logs kept 2 months. [R SyncDeleted]
- Sync endpoints that matter here: sync/CRM/Accounts, Addresses, BankAccounts, Contacts; sync/Financial/BankEntries, GLAccounts, GLClassifications, PurchaseEntries, SalesEntries, TransactionLines; sync/Logistics/Items; sync/Project/Projects; sync/SalesInvoice/SalesInvoices; sync/Documents/Documents and DocumentAttachments; sync/Cashflow/PaymentTerms. [R index]
- Bulk endpoints (/api/v1/{division}/bulk/...): Cashflow/Payments, Cashflow/Receivables, CRM/Accounts, Addresses, Contacts, Documents/*, Financial/GLAccounts, GLClassifications, TransactionLines, Logistics/Items, SalesInvoice/SalesInvoices and Lines. 1000 per page. [R index]
- Sync TransactionLines: LineNumber 0 is the header, 1 or higher a line; EntryID stable, Timestamp changes. [R Sync TransactionLines]

## 7. Webhooks

- Endpoint /api/v1/{division}/webhooks/WebhookSubscriptions, GET POST PUT DELETE. Fields: ID, CallbackURL (mandatory), Topic (mandatory, e.g. Accounts, Items, StockPositions), IsInstant (GoodsDeliveries only), ClientID, Division, UserID. [R WebhooksWebhookSubscriptions]
- Topics seen on resource pages: Accounts, BankAccounts, Contacts, Documents, DocumentAttachments, GLAccounts, BankEntries, CashEntries, TransactionLines, GeneralJournalEntries, Items, Projects, PurchaseEntries, SalesEntries, SalesInvoices and more. [R index, resource pages]
- Subscribing to a header topic also sends the lines resource events (SalesEntries gives SalesEntryLines; PurchaseEntries gives PurchaseEntryLines; BankEntries gives BankEntryLines; GeneralJournalEntries gives GeneralJournalEntryLines). [R each page]
- Property-level triggers: pages mark properties that fire an event when changed. [R GLAccounts, SalesInvoices]
- Payload and retries: NOT STATED IN DOCS (pages checked: WebhookSubscriptions).
- [KB-x, Webhooks article excerpt] Each notification carries a hash code to check against the webhook secret; HMAC-SHA256 over the JSON of the Content node.

## 8. Errors

- NOT STATED IN DOCS (pages checked: all resource pages, index). Only 429 appears, from [KB-x].
- Webhook IsInstant on a non-GoodsDeliveries topic "returns an error". [R WebhookSubscriptions]

## 9. Data conventions

- Dates are Edm.DateTime; the /Date(...)/ wire format is NOT STATED IN DOCS (pages checked: all read).
- Money: Edm.Double. Fields come in pairs: AmountDC (division default currency) and AmountFC (transaction currency); Rate or ExchangeRate; AmountFC x RateFC = AmountDC. [R PurchaseEntries, Receivables]
- IDs: Edm.Guid. Header lines have LineNumber 0 and AmountDC equals the sum of lines. [R SalesEntries]
- Currency fields are codes (String). Foreign currency only if the Currency module is licensed. [R Receivables]
- Timestamps in sync are Int64 row versions. [R SyncDeleted]

## 10. Objects

a. Division settings. GET Divisions (above): Currency, Country, Legislation, VATNumber, Status. No financial year field. Year setup is in GET /api/v1/{division}/financial/FinancialPeriods: ID, FinYear (Int16), FinPeriod (Int16), StartDate, EndDate; "A financial year can differ from a calendar year"; GET only. [R Divisions, FinancialPeriods]

b. GL accounts: /financial/GLAccounts, GET POST PUT DELETE, webhooks. Mandatory Code, Description. Fields: ID, Type (Int32), BalanceSide (D or C), BalanceType (B balance sheet, W profit and loss), VATCode, Costcenter, Costunit, UseCostcenter/UseCostunit (0 optional, 1 mandatory, 2 no), IsBlocked, Matching, ReportingCode. Type codes: 10 Cash, 12 Bank, 14 Credit card, 16 Payment services, 20 Accounts receivable, 21 Prepayment AR, 22 Accounts payable, 24 VAT, 25 Employees payable, 26 Prepaid expenses, 27 Accrued expenses, 29 Income taxes payable, 30 Fixed assets, 32 Other assets, 35 Accumulated depreciation, 40 Inventory, 50 Capital stock, 52 Retained earnings, 55 Long term debt, 60 Current portion of debt, 90 General, 100 Tax payable, 110 Revenue, 111 Cost of goods, 120 Other costs, 121 SG&A, 122 Depreciation, 123 R&D, 125 Employee costs, 126 Employment costs, 130 Exceptional costs, 140 Exceptional income, 150 Income taxes, 160 Interest income, 300 to 302 year end. [R GLAccounts]
   Classifications: GET /financial/GLClassifications (also bulk and sync): ID, Code, Name, Description, Parent (Guid), Balance (debit/credit), PeriodType (instant or duration), Abstract, TaxonomyNamespace, Division (empty for general taxonomies). It is an XBRL-style taxonomy. [R GLClassifications]

c. CRM accounts: /crm/Accounts, GET POST PUT DELETE, webhooks. Mandatory Name. IsSupplier (Boolean), IsSales (Boolean), no IsCustomer; "If the status field is filled this means the account is a customer." Status: A none, S suspect, P prospect, C customer. Type: A relation, D division. Also ID, Code, Email, Phone, VATNumber, Parent, PurchaseCurrency, SalesCurrency, InvoicingMethod (1 paper, 2 email, 4 mailbox, 8 send and track, 32 Peppol), StartDate/EndDate. [R CRMAccounts]

d. Items: /logistics/Items, GET POST PUT DELETE, webhooks. Mandatory Code, Description. Fields: ID, ItemGroup, Unit, StandardSalesPrice, CostPriceStandard, SalesVatCode, IsSalesItem, IsPurchaseItem, IsStockItem, StartDate/EndDate, GLRevenue, GLCosts, GLStock, Stock (read-only). [R Items]

e. VAT codes: /vat/VATCodes, GET POST PUT DELETE. Mandatory Code, Description. Type B base only, E excluding, I including, N no VAT. Percentage, VATPercentages (with start and end dates; only on POST), GLToClaim, GLToPay, VATTransactionType (B, P, S), Charged, IsBlocked. Delete only if not used. [R VATCodes]

f. Sales invoices vs sales entries.
   - SalesInvoices /salesinvoice/SalesInvoices GET POST PUT DELETE: for "send out an invoice to a customer"; if you do not want to send, "SalesEntries API" is recommended. Mandatory Journal, OrderedBy (Guid), SalesInvoiceLines. Fields InvoiceID, InvoiceTo, InvoiceDate, InvoiceNumber, Status (10 draft, 20 open, 50 processed), Type (8020 invoice, 8021 credit note, 8023 direct invoice, 8024 direct credit note), DueDate, AmountFC, VATAmountFC. Printing creates the financial transaction. [R SalesInvoices]
   - SalesEntries /salesentry/SalesEntries GET POST PUT DELETE: financial entries for sales invoices. Mandatory Customer (Guid), Journal, SalesEntryLines. Fields EntryID, EntryDate, DueDate, PaymentCondition, EntryNumber, InvoiceNumber, AmountDC/FC, VATAmountDC/FC, Currency, Rate, Status (20 open, 50 processed), Type (20 sales entry, 21 credit note), YourRef, Reversal. [R SalesEntries]

g. Credit notes: sales Type 8021/8024 on SalesInvoices, Type 21 on SalesEntries, Type 31 on PurchaseEntries. "For a credit invoice, the amount should be negative" (GAccountAmountFC). No separate endpoint. [R SalesInvoices, SalesEntries, PurchaseEntries]

h. Purchase entries (bills): /purchaseentry/PurchaseEntries GET POST PUT DELETE, webhooks. Mandatory Journal, Supplier (Guid), PurchaseEntryLines. Fields EntryID, EntryDate (invoice date), DueDate, InvoiceNumber (Int32), AmountDC/FC, VATAmountDC/FC, Currency, Rate, Status (5 rejected, 20 open, 50 processed), Type (30 purchase entry, 31 purchase credit note), ReportingPeriod/Year, YourRef. [R PurchaseEntries]

i. Payments and receipts. Cashflow/Receivables /cashflow/Receivables GET, PUT; Cashflow/Payments /cashflow/Payments GET, PUT. They list items to collect or pay, grouped by bank account and status; PUT changes payment method, description, payment reference to prepare collection or payment. Status 20 open, 30 selected, 40 processed, 50 matched. PaymentMethod B on credit, I collection, K cash, V credit card. Matching is on AmountDC. Links: TransactionEntryID (SalesEntries), TransactionID (SalesEntryLines), IsFullyPaid, InvoiceNumber, YourRef. GLAccount type 20 for receivables, 22 for payables. How a payment is applied to an invoice: NOT STATED IN DOCS (pages checked: Receivables, Payments, BankEntryLines). BankEntryLines has OurRef (Int32 invoice number) and Account (Guid), but the page does not explain matching. [R Receivables, Payments, BankEntryLines]

j. General journal entries: /generaljournalentry/GeneralJournalEntries GET POST DELETE (no PUT). Mandatory JournalCode, GeneralJournalEntryLines. Created entries get Type 90 (Other); Type 10 opening balance cannot be created. Fields EntryID, Currency, ExchangeRate, FinancialPeriod, FinancialYear, Status (5, 20, 50), Reversal. [R GeneralJournalEntries]

k. Bank and cash entries. BankEntries /financialtransaction/BankEntries GET POST DELETE; mandatory JournalCode, BankEntryLines; OpeningBalanceFC, ClosingBalanceFC (opening plus lines must equal closing); Status 20 or 50. BankEntryLines GET POST; mandatory EntryID, GLAccount, AmountFC; optional Account, Date, Description, OurRef, VATCode, OffsetID. CashEntries /financialtransaction/CashEntries GET POST DELETE, same header shape with CashEntryLines. Journals /financial/Journals GET POST PUT DELETE; Type 10 cash, 12 bank, 16 payment service, 20 sales, 21 return invoice, 22 purchase, 23 received return invoice, 90 general. [R BankEntries, BankEntryLines, CashEntries, Journals]

l. Exchange rates: /financial/ExchangeRates GET POST PUT DELETE. Fields ID, SourceCurrency (mandatory, the foreign currency), TargetCurrency (division default), Rate, StartDate (valid until the next rate). Rate stored as "1 TARGET CURRENCY = 1/x SOURCE CURRENCY" (as printed on the page). [R ExchangeRates]

m. Tracking. Projects /project/Projects GET POST PUT DELETE, webhooks; POST needs Code, Description, Type; fields Account, Manager, StartDate/EndDate, BudgetedRevenue. Cost centers /hrm/Costcenters and cost units /hrm/Costunits exist in the index (pages not read). GL accounts, bank entry lines and sync transaction lines carry CostCenter, CostUnit, Project, Asset. [R Projects, index, GLAccounts, BankEntryLines]

n. Documents. /documents/Documents GET POST PUT DELETE, webhooks; mandatory Subject, Type (document type ID); links Account, Contact, Item, Project, FinancialTransactionEntryID; DocumentViewUrl; ProposedEntryStatus (0 void, 5, 20, 50). /documents/DocumentAttachments GET POST DELETE; mandatory Attachment (Edm.Binary, Base64), Document (Guid), FileName; FileSize, Url (append &Download=1 to download original). Size limit NOT STATED IN DOCS. [R Documents, DocumentAttachments]

## 11. Reports

- ReportingBalance GET /financial/ReportingBalance: grouped by division, year, period, GL account, cost center, cost unit, type, status. Fields Amount, AmountDebit, AmountCredit, BalanceType, Count, GLAccountCode, ReportingYear, ReportingPeriod, Status (20, 50). No mandatory filter stated; "include a reporting year in the filter". Open and processed included. [R FinancialReportingBalance]
- ReportingBalanceByClassification GET /read/financial/ReportingBalanceByClassification: same plus ClassificationCode, ClassificationDescription, GLScheme. "you must supply all parameters"; parameter names NOT STATED IN DOCS. [R ReadFinancialReportingBalanceByClassification]
- ProfitLossOverview GET /read/financial/ProfitLossOverview: only {division}. Returns current and previous year and period: Revenue*, Costs*, Result*, CurrencyCode. [R ReadFinancialProfitLossOverview]
- AgingReceivablesList GET /read/financial/AgingReceivablesList and AgingPayablesList: per account, AgeGroup1..4 (Int32), AgeGroup1..4Amount, descriptions, TotalAmount, CurrencyCode. No mandatory parameters. [R both pages]
- ReceivablesList GET /read/financial/ReceivablesList and PayablesList: open items with Amount, AmountInTransit, DueDate, InvoiceDate, InvoiceNumber, EntryNumber, JournalCode, YourRef, AccountId; PayablesList adds ApprovalStatus (1 to 4). [R both pages]
- Transaction lines as general ledger: GET /bulk/Financial/TransactionLines (1000 per page) and /sync/Financial/TransactionLines. Fields EntryID, LineNumber, GLAccount, AmountDC, AmountFC, VATCode, Type, Status, FinancialYear, FinancialPeriod, JournalCode, Account, Date. Type examples 10 opening, 20 sales entry, 30 purchase entry, 40 cash flow, 50 VAT return, 80 revaluation. [R BulkFinancialTransactionLines]

## 12. Known gaps and quirks

- GeneralJournalEntries has no PUT; BankEntries, CashEntries have no PUT. [R pages]
- Bank and cash entries POST must include lines; opening plus lines must equal closing. [R BankEntries]
- No IsCustomer flag; customer is Status = C. [R CRMAccounts]
- Division move resets timestamps; resync needed. [R Divisions]
- Sync deletions only kept 2 months. [R SyncDeleted]
- Items: IsStockItem and IsWebshopItem unavailable on CRM Standalone license; package items only created in hosting administration. [R Items]
- Me: ThumbnailPicture "never return a value". [R SystemSystemMe]
- Return sections on report pages are empty; examples show only bare URIs. [R report pages]
- Property relevance depends on legislation and package. [R SalesEntries, PurchaseEntries]

## 13. Official SDKs

- NOT STATED IN DOCS (pages checked: index).

## 14. Sources

Read (official):
- https://start.exactonline.nl/docs/HlpRestAPIResources.aspx
- HlpRestAPIResourcesDetails.aspx?name= (same host) for: SystemSystemMe, SystemSystemDivisions, FinancialGLAccounts, FinancialGLClassifications, CRMAccounts, LogisticsItems, VATVATCodes, SalesInvoiceSalesInvoices, SalesEntrySalesEntries, PurchaseEntryPurchaseEntries, CashflowReceivables, CashflowPayments, GeneralJournalEntryGeneralJournalEntries, FinancialTransactionBankEntries, FinancialTransactionBankEntryLines, FinancialTransactionCashEntries, FinancialExchangeRates, ProjectProjects, DocumentsDocuments, DocumentsDocumentAttachments, SyncDeleted, WebhooksWebhookSubscriptions, SyncFinancialTransactionLines, ReadSyncSyncSyncTimestamp, BulkFinancialTransactionLines, FinancialJournals, FinancialFinancialPeriods, FinancialReportingBalance, ReadFinancialReportingBalanceByClassification, ReadFinancialProfitLossOverview, ReadFinancialAgingReceivablesList, ReadFinancialAgingPayablesList, ReadFinancialReceivablesList, ReadFinancialPayablesList
Tried, did not render (JS app, "CSS Error"):
- https://support.exactonline.com/community/s/knowledge-base
- https://support.exactonline.com/community/s/article/All-All-DNO-Simulation-gen-apilimits?language=en_GB
- https://support.exactonline.com/community/s/article/All-All-HNO-Concept-general-exactonlineappcentre-appcent-apilimitc
- https://support.exactonline.com/community/s/knowledge-base?language=en_US#All-All-DNO-Content-oauth-eol-oauth-devstep4
Excerpts only (via web search results): the three KB URLs above, plus https://support.exactonline.com/community/s/knowledge-base?language=en_US#All-All-DNO-Content-webhooksc
