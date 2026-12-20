# Sage Intacct API facts

STATUS: PARTIAL. The REST API documentation (https://developer.sage.com/intacct/docs/ and /intacct) returned HTTP 403
to WebFetch and a Cloudflare "Sorry, you have been blocked" page to headless Playwright (run_code_unsafe, own page).
No REST page, REST OpenAPI file, REST endpoint path, REST OAuth URL or REST scope could be read. Every fact below is
from the XML API pages on developer.intacct.com and the vendor GitHub org. Items marked NOT STATED / NOT READ are gaps.

## 1. Product and API identity
- Product: Sage Intacct. Two APIs: XML Web Services API (legacy per vendor) and REST API (recommended).
- Vendor statement: "We recommend using the REST API for your client applications." (https://developer.intacct.com/api/)
- Docs are moving to https://developer.sage.com/intacct with FY27 R1; "the XML API itself is staying the same" (https://developer.intacct.com/)
- XML endpoint: "The endpoint is always https://api.intacct.com/ia/xml/xmlgw.phtml initially." POST only; "HTTP GET requests
  are not supported and will be blocked as of January 15, 2023." Validate endpoints are *.intacct.com. (https://developer.intacct.com/web-services/)
- XML API: dtdversion 3.0 "strongly recommended" (generic and object-specific functions). Response formats xml (default), json, csv.
- REST base URLs (prod, sandbox), REST format: NOT READ (docs blocked). Pages tried: developer.sage.com/intacct/docs/, /intacct, /intacct/docs/openapi/, /intacct/docs/openapi/openapi.json (all 403).
- Sandbox base URL: NOT READ.

## 2. Developer access
- XML: "You must have an active Sage Intacct Web Services developer license, which includes a Web Services sender ID and password."
  "If you need a developer license, contact your account manager." (https://developer.intacct.com/web-services/)
- "Your Web Services sender ID must be authorized for use in a given company." A sender ID can be authorized for more than one company; auditable via a report.
- SDK README: requires "an active Sage Intacct Web Services Developer license" (https://github.com/Intacct/intacct-sdk-js).
- Free sandbox, partner certification, fees: NOT READ.
- REST developer access / client registration: NOT READ.

## 3. Authentication
- XML: control element has senderid + password (both case sensitive, required), controlid, uniqueid (default true, blocks repeat of completed ops), dtdversion, includewhitespace, policyid (async), showadditionalerrorinfo.
- Authentication element: either login (userid, companyid, password) or sessionid. Session is "the preferred way to make repeated API requests"; obtained with getAPISession, tied to one set of user credentials and one endpoint; every response includes projected session timeout. A dedicated Web Services user account is "strongly recommended". Login on every request is discouraged. (https://developer.intacct.com/web-services/requests/)
- REST OAuth 2.0 flow (authorize URL, token URL, scopes, token lifetimes, refresh rotation, revocation): NOT READ. Docs blocked.

## 4. Tenancy
- Company ID (tenant) is in the login credentials (companyid). Sender ID may be authorized for many companies. (https://developer.intacct.com/web-services/)
- Multi-entity shared company: add locationid to the login to target an entity; the page says entities are "typically different locations of a single company". (https://developer.intacct.com/web-services/requests/)
- Console slide-in (distributed child company): add clientid and locationid to login, or combine in companyid as myConsoleId|clientCompanyId|entityId. Console user/password are for the console, not the client company.
- Entity object: LOCATIONENTITY. "Entity is a type of location (a dimension) that is available in multi-entity shared companies only." Operations: lookup, query (pagesize 1-2000, default 100), readByQuery (1-1000), read (by record number), readByName (entity id e.g. 100-US), readEntityDetails (no params; returns entities the current user can access: id, name, recordno, currency, firstfiscalmonth, firstfiscaltaxmonth, weekstart). Currency falls back to top level base currency. showprivate=true exposes private entities. Fields named: LOCATIONID, NAME, RECORDNO, STATUS (T active, F inactive). (https://developer.intacct.com/api/company-console/entities/)
- Page does not define top-level vs entity-level objects or shared objects. NOT STATED on that page.
- How a REST call targets one entity: NOT READ.
- Can one token reach several companies: NOT READ.

## 5. Rate limits and concurrency
- XML: "Sage Intacct limits the number of concurrent connections to the gateway by tenant (company ID)." Excess requests are held about 5 seconds or until earlier ones finish, processed first in first out. Large requests can time out the sender process after 15 minutes. No numeric concurrency limit, error code or headers on the page. (https://developer.intacct.com/web-services/)
- REST limits: NOT READ.

## 6. Pagination, filtering, incremental sync (XML)
- query: pagesize 1-2000 default 100; offset default 0. Each offset call is a new query; data changes between calls may miss records. Over 2000 records use offsets. Docs also advise "Limit queries to fewer than 1000 records and paginate". (https://developer.intacct.com/web-services/queries/)
- readByQuery (legacy): pagesize 1-1000, readMore with result ID or object name, last batch numremaining="0".
- Query filter operators: equalto, notequalto, lessthan, lessthanorequalto, greaterthan, greaterthanorequalto, isnull, isnotnull, between, in, notin, like, notlike, and/or. Case sensitive unless caseinsensitive option. Top-level filter allows one operator.
- Modified-since filter (WHENMODIFIED): NOT STATED on the queries page (only WHENCREATED in examples). GLACCOUNTBALANCE lists WHENCREATED and WHENMODIFIED as fields. Deleted-record reporting: NOT STATED on queries page.
- REST paging/filter: NOT READ.

## 7. Webhooks / events
- NOT READ. (Not covered by pages fetched. Pages not tried.)

## 8. Errors
- XML: failed response contains an error message; on a transaction failure "The entire transaction in this operation has been rolled back due to an error." Error handling page linked in nav but not read. showadditionalerrorinfo adds an additionalinfo section. (https://developer.intacct.com/web-services/)
- REST error shape: NOT READ.

## 9. Data conventions
- Dates in the object API: mm/dd/yyyy (WHENCREATED, WHENPOSTED, WHENDUE, BATCH_DATE, REVERSEDATE, EXCH_RATE_DATE). Legacy API uses nested year/month/day elements. (apbill and journal-entries pages)
- Currency: values with more than 2 decimals are rounded to two; round before sending. Booleans true/false. Multi-pick-list custom fields joined with #~#.
- Multi-currency fields on bills/invoices/journals: CURRENCY, BASECURR, EXCH_RATE_TYPE_ID, EXCHANGE_RATE (invoice: EXCHRATEDATE, EXCHRATETYPE, EXCHRATE).
- Record id: RECORDNO integer. It can change when a Purchasing (bill) or Order Entry (invoice) sourced transaction is updated; filter on MODULEKEY.
- Optimistic concurrency: NOT STATED on pages read. Time zone rules: NOT READ.

## 10. Objects (XML API names; REST support NOT READ for every object)
Source for REST support per object: none readable. For each object below, "REST" column cannot be filled.
Known only: invoice create/update/reverse are "legacy only" in the XML object API (create_invoice, update_invoice, reverse_invoice), i.e. only function-style calls.

### f. Sales invoice: ARINVOICE (https://developer.intacct.com/api/accounts-receivable/invoices/)
- Ops: lookup, query, readByQuery (legacy), read by RECORDNO, retrievepdf (base64), create_invoice (legacy only), update_invoice (legacy only), reverse_invoice (legacy only), delete / delete_invoice.
- Fields: RECORDNO, CUSTOMERNAME, CUSTOMERID, MODULEKEY (4.AR or 8.SO), DATECREATED, DATEPOSTED, DATEDUE, TERMNAME, INVOICENO, PONUMBER, DESCRIPTION, EXTERNALID, BASECURR, CURRENCY, EXCHRATEDATE, EXCHRATETYPE, EXCHRATE, NOGL (default false), SUPDOCID, TAXSOLUTIONID, CUSTOMFIELDS. action Draft or Submit (default Submit).
- Line item: amount, glaccountno or accountlabel (required); offsetglaccountno, memo, key, totalpaid, totaldue; locationid (required in multi-entity companies), departmentid, classid, warehouseid, customerid, vendorid, employeeid, itemid, contractid, projectid, taskid (needs projectid), costtypeid (needs projectid and taskid), revrec fields, allocationid, customfields, taxentries (AU, GB, ZA). Update lines use updatelineitem with line_num; taxentries replace the set.

### h. Bill: APBILL, lines APBILLITEM (https://developer.intacct.com/api/accounts-payable/bills/)
- Ops: lookup, query, readByQuery (legacy), read by RECORDNO, create (legacy create_bill; needs at least one line), update (legacy update_bill), reverse_bill (legacy only), delete (legacy delete_bill), recallApBill (2023 R4).
- STATE: D Draft, PA Partially Approved, S Submitted, U Declined, A Posted. MODULEKEY: 3.AP or 9.PO. ACTION: Submit (default) or Draft. PAYMENTPRIORITY: urgent, high, normal (default), low. ONHOLD boolean. INCLUSIVETAX boolean (AU, GB, ZA).
- Header fields: VENDORID, RECORDID (bill number), DOCNUMBER, DESCRIPTION, TERMNAME, SUPDOCID, PRBATCH, CURRENCY, BASECURR, EXCH_RATE_TYPE_ID, EXCHANGE_RATE, TAXSOLUTIONID, WHENCREATED, WHENPOSTED, WHENDUE.
- Line: ACCOUNTNO or ACCOUNTLABEL, OFFSETGLACCOUNTNO, TRX_AMOUNT (pre-tax) or TOTALTRXAMOUNT (tax inclusive), dimensions LOCATIONID, DEPARTMENTID, PROJECTID, TASKID, COSTTYPEID, CUSTOMERID, VENDORID, EMPLOYEEID, ITEMID, CLASSID, CONTRACTID, WAREHOUSEID, ALLOCATION, GLDIM*; ENTRYDESCRIPTION, FORM1099*, BILLABLE; TAXENTRIES.
- Update semantics: to add a line send all existing lines plus new; to delete send only those to keep; header-only update needs no lines.

### j. Journal entry: GLBATCH, lines GLENTRY (https://developer.intacct.com/api/general-ledger/journal-entries/)
- Ops: lookup, query, readByQuery, read by RECORDNO, create (legacy create_gltransaction), update (replace entries), delete (legacy delete_gltransaction).
- GLBATCH fields: RECORDNO, BATCH_TITLE, BATCH_DATE, REVERSEDATE (must be later than BATCH_DATE), JOURNAL, STATE, REFERENCENO, TRANSACTIONSOURCE, ENTRIES.
- STATE query values: I Draft, S Submitted, X Partially Approved, A Approved, P Posted, R Declined, L Reversal Pending, Z Reversed. Create/update: Posted or Draft (default Posted).
- GLENTRY: RECORDNO, BATCHNO, ACCOUNTNO, TR_TYPE (1 debit, -1 credit), TRX_AMOUNT, CURRENCY, EXCH_RATE_TYPE_ID, EXCHANGE_RATE, DESCRIPTION, ALLOCATION, SPLIT. At least two lines, balanced. LOCATION required if multi-entity enabled.
- Dimension fields on entries: DEPARTMENT, LOCATION, PROJECTID, TASKID, COSTTYPEID, CUSTOMERID, VENDORID, EMPLOYEEID, ITEMID, CLASSID, CONTRACTID, WAREHOUSEID.

### m. Dimensions (standard dimension fields, from the three pages above)
- location (entity is a location type), department, class, project (with task, cost type), customer, vendor, employee, item, warehouse, contract, plus user-defined GLDIM*. Dimension object pages (LOCATION, DEPARTMENT, CLASS, PROJECT, CUSTOMER, VENDOR, EMPLOYEE, ITEM): NOT READ.

### Other objects (a, b, c, d, e, g, i, k, l, n)
- General Ledger section lists: Account Allocation Groups, Account Allocations, Account Balances, Account Group Purposes, Account Groups, Accounts, Budgets, General Ledger Details, Journal Entries, Recurring Account Allocations, Reporting Periods, Statistical Accounts, Statistical Journal Entries, Transaction Allocations, Trial Balances (https://developer.intacct.com/api/general-ledger/). Field-level content of these: NOT READ.
- Company/org info, chart of accounts fields and account types, customer/vendor split, items, tax, credit memos, vendor credits, payments, bank, currencies, attachments: NOT READ.

## 11. Reports
- GL section says no separate "financial report" object; page does not describe trial balances, account balances or reporting periods beyond listing them. (https://developer.intacct.com/api/general-ledger/)
- Account balances (https://developer.intacct.com/api/general-ledger/account-balances/): object GLACCOUNTBALANCE. Operations: get_accountbalances (legacy; one account, range, or account group; by reporting period or date range); get_accountbalancesbydimensions (grouped by standard or user-defined dimensions; actual, budget, or both); readReport with get_accountbalancesbydimensions (async, returns report ID) then readMore by report ID (report deleted after last page); lookup; readByQuery.
- Parameters: reportingperiodname or startdate/enddate; dimension filter ids (locationid, departmentid, with _subs flags); groupby (e.g. location,department); contentselection Budget or Actual and Budget; budgetid; budgetcomparison; startaccountno/endaccountno.
- GLACCOUNTBALANCE fields: PERIOD (required filter, must be budgetable reporting period), BOOKID (e.g. ACCRUAL, CASH, GAAP/TAX book ids), CURRENCY, OPENBAL, TOTDEBIT, TOTCREDIT, TOTADJDEBIT, TOTADJCREDIT, FORBAL, ENDBAL, ACCOUNTREC, ACCOUNTNO, ACCOUNTTITLE, dimension ids/names/*DIMKEY, WHENCREATED, WHENMODIFIED.
- Trial balance: object "Trial Balances" is listed in the GL index, but its page was not read. The account-balances page documents no trial balance operation.
- P&L, balance sheet, general ledger detail ("General Ledger Details" listed, not read), aged AR, aged AP, cash flow: NOT READ. Whether a REST report API exists for P&L/balance sheet: NOT READ.

## 12. Known gaps and quirks
- Invoice create/update/reverse are legacy-function only on the XML object page.
- Offset paging re-runs the query each call; changing data can skip records.
- RECORDNO of Purchasing/Order Entry sourced transactions can change on update.
- Entities page contains copy errors ("department" in read/readByName text).
- Developer docs migrating from developer.intacct.com to developer.sage.com/intacct at FY27 R1.
- Which objects are XML-only vs REST: NOT READ.

## 13. Official SDKs (https://github.com/Intacct)
- intacct-sdk-js: "Official Sage Intacct SDK for JavaScript on Node.js", Apache-2.0, last updated Apr 23, 2026; Node 14.20.0+; XML SDK, vendor says it is "no longer actively developing enhancements" for XML SDKs and recommends REST. No version number read.
- intacct-sdk-php (Apache-2.0, Mar 27, 2025), intacct-sdk-net (Apache-2.0, Mar 27, 2025), intacct-sdk-python (work in progress, Jan 23, 2019), intacct_dtd (XML schemas, Apache-2.0, Apr 2, 2025).
- REST SDK or REST OpenAPI repo: NOT FOUND in the org listing (10 of 11 repos shown).

## 14. Sources read
- https://developer.intacct.com/
- https://developer.intacct.com/api/
- https://developer.intacct.com/web-services/
- https://developer.intacct.com/web-services/requests/
- https://developer.intacct.com/web-services/queries/
- https://developer.intacct.com/api/company-console/
- https://developer.intacct.com/api/company-console/entities/
- https://developer.intacct.com/api/accounts-payable/bills/
- https://developer.intacct.com/api/accounts-receivable/invoices/
- https://developer.intacct.com/api/general-ledger/
- https://developer.intacct.com/api/general-ledger/journal-entries/
- https://developer.intacct.com/api/general-ledger/account-balances/
- https://github.com/Intacct and https://github.com/Intacct/intacct-sdk-js
- Blocked (403 / Cloudflare): https://developer.sage.com/intacct/docs/, https://developer.sage.com/intacct, .../openapi/, .../openapi/openapi.json
