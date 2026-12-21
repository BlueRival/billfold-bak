# FreeAgent API (fact sheet)

## Still not stated in official sources

- NOT STATED IN DOCS (pages checked: /docs/quick_start, /docs/introduction, /docs/api_terms): approval process for apps before production use.
- NOT STATED IN DOCS (pages checked: /docs/oauth, /docs/introduction, /docs/using_curl): an OAuth token revoke endpoint.
- NOT STATED IN DOCS (pages checked: /docs/oauth): a refresh token lifetime in prose (only a sample value of 631151957 seconds is shown), and OAuth scopes (access levels are per resource, see section 3).
- NOT STATED IN DOCS (pages checked: /docs/introduction, /docs/using_curl, /docs/account_locks, /docs/changes, /docs/how-to_guides): error body shape (except the 429 plain text body) and a list of error status codes.
- NOT STATED IN DOCS (pages checked: /docs/changes, /docs/introduction, /docs/how-to_guides): webhooks.
- NOT STATED IN DOCS (pages checked: /docs/invoices, /docs/contacts, /docs/bills, /docs/bank_transactions): how deleted records are reported to an incremental sync.
- NOT STATED IN DOCS (pages checked: /docs/introduction, /docs/currencies): date and money format rules in a general section, a list of supported markets, and a currency or exchange rate endpoint.
- NOT STATED IN DOCS (pages checked: /docs/, /docs/how-to_guides, /docs/changes): official SDKs.
- NOT STATED IN DOCS (pages checked: /docs/quick_start): sandbox lead time and usage limits.
- NOT STATED IN DOCS (pages checked: /docs/bank_transactions, /docs/transactions): a general ledger endpoint other than /v2/accounting/transactions.
- NOT STATED IN DOCS (pages checked: /docs/sales_tax): a general sales tax rate list endpoint (only the EC MOSS rate endpoint is documented there).
- NOT FETCHED: aged debtors/creditors reports (no page in the docs index), /docs/users, /docs/expenses, /docs/estimates, /docs/timeslips and other pages outside the requested list.

## Where the facts come from

Official pages on https://dev.freeagent.com/docs/ read on 2026-12-21; each fact names its page. Page content was read through a summarizing fetch tool, not raw HTML.

## 1. Product and API identity

- Product: FreeAgent API, REST, OAuth 2.0, XML or JSON. Source: https://dev.freeagent.com/docs/
- Version in path: /v2/. Source: https://dev.freeagent.com/docs/introduction
- Date-based versioning: header X-Api-Version with a date (example 2024-10-01). No header gives the behaviour from before versioning. A date with no matching version falls back to the previous version. Only breaking changes make a version. Source: https://dev.freeagent.com/docs/versioning
- Production base: https://api.freeagent.com/v2/. Sandbox base: https://api.sandbox.freeagent.com/v2/. Sources: https://dev.freeagent.com/docs/quick_start, https://dev.freeagent.com/docs/introduction
- All access is HTTPS. Verbs GET, POST, PUT, DELETE. A User-Agent header is required. Accept and Content-Type choose application/json or application/xml. Source: https://dev.freeagent.com/docs/introduction
- Company types in the API: UkLimitedCompany, UkLimitedLiabilityPartnership, UkPartnership, UkSoleTrader, UkUnincorporatedLandlord, UsLimitedLiabilityCompany, UsPartnership, UsSoleProprietor, UsCCorp, UsSCorp, UniversalCompany. Source: https://dev.freeagent.com/docs/company
- Markets: no market list is stated; the company types imply UK, US and "Universal". Source: https://dev.freeagent.com/docs/company
- Company API and Accountancy Practice API need separate apps. Source: https://dev.freeagent.com/docs/introduction

## 2. Developer access

- Register an app in the Developer Dashboard (My Apps); you get an OAuth identifier and secret. Source: https://dev.freeagent.com/docs/quick_start
- Sandbox: create a free temporary FreeAgent account at signup.sandbox.freeagent.com/signup, then complete the company setup stages or the API gives unexpected errors. Source: https://dev.freeagent.com/docs/quick_start
- Sandbox lead time and limits: NOT STATED IN DOCS (pages checked: quick_start). Except: header X-RateLimit-Test lowers sandbox calls to 5 per minute (introduction).
- Practice sandbox: request a free temporary Practice Dashboard sandbox account by email to the integrations team. Source: https://dev.freeagent.com/docs/accountancy_practice_api
- App approval: NOT STATED IN DOCS (pages checked: quick_start, api_terms). api_terms describes no formal approval process.
- API fees: "Access to the API is free, unless you have a specific arrangement in place" (cl. 4.1). Fees may be introduced with at least 30 days notice (cl. 4.2). Source: https://dev.freeagent.com/docs/api_terms
- Integrations Directory listing: by email request; at least three paying customers and a commitment to first line support. Source: https://dev.freeagent.com/docs/
- Terms: no hardcoded credentials in code or public OAuth clients; use OAuth 2.0 and the latest API version; do not provide functionality to migrate data to a competitor; do not store data between sessions without user consent. Source: https://dev.freeagent.com/docs/api_terms
- Client secret rotation: up to 2 active secrets per app, generated on My Apps, shown once; revoke the old one after migrating. Source: https://dev.freeagent.com/docs/rotating_client_secrets

## 3. Authentication

- Authorize: https://api.freeagent.com/v2/approve_app with client_id, response_type=code, redirect_uri (must match one registered in the dashboard), optional state. Source: https://dev.freeagent.com/docs/oauth
- Token: https://api.freeagent.com/v2/token_endpoint, POST with HTTP Basic (client id and secret), grant_type=authorization_code and code. Authorization code expires after 15 minutes. Source: https://dev.freeagent.com/docs/oauth
- Sandbox: change the server to api.sandbox.freeagent.com; the quick start gives /v2/approve_app and /v2/token_endpoint on the sandbox host. Sources: oauth, quick_start
- Access token: "currently valid for one hour but this may change in future"; sample expires_in 3600. Source: https://dev.freeagent.com/docs/oauth
- Refresh token: sample refresh_token_expires_in 631151957 seconds; no prose lifetime. Refresh with grant_type=refresh_token; response has a new access token and a new refresh token. Source: https://dev.freeagent.com/docs/oauth
- Token use: Authorization: Bearer TOKEN. One access token and one refresh token per authorised user per app. Source: https://dev.freeagent.com/docs/oauth
- Revoke: NOT STATED IN DOCS (pages checked: oauth).
- Scopes: none; access levels instead, minimum per resource: 0 No Access, 1 Time, 2 My Money, 3 Contacts & Projects, 4 Invoices Estimates & Files, 5 Bills, 6 Banking, 7 Tax Accounting & Users, 8 Full. Source: https://dev.freeagent.com/docs/introduction

## 4. Tenancy

- A token belongs to one authorised user and the company of that user; GET /v2/company returns the authenticated company. Source: https://dev.freeagent.com/docs/company, https://dev.freeagent.com/docs/oauth
- Practice access: apps with "Enable Accountancy Practice API" are authorised by account managers; each client is reached by adding header X-Subdomain with the client subdomain. All standard endpoints work this way. Source: https://dev.freeagent.com/docs/accountancy_practice_api
- Practice endpoints: GET /v2/clients (view: all, active, inactive, closed, practice, linked, copilot, demo; sort created_at or updated_at; from_date, to_date, updated_since; minimal_data=true gives id, name, subdomain and per_page max 500), GET /v2/account_managers, /v2/account_managers/:id, /v2/account_managers/me, GET /v2/practice. Source: https://dev.freeagent.com/docs/accountancy_practice_api
- Company has fields id, subdomain, name. Source: https://dev.freeagent.com/docs/company

## 5. Rate limits

- 120 requests per minute and 3600 per hour per user; 15 token refreshes per minute. Source: https://dev.freeagent.com/docs/introduction
- Practice API limits apply per client sub-domain, not per practice. Source: introduction
- Over limit: HTTP 429 with Retry-After header (example 60) and a plain text body (example "You must not exceed 15 requests per 60 seconds"). Source: introduction
- Other rate limit response headers (remaining, reset): NOT STATED IN DOCS (pages checked: introduction).
- FreeAgent may restrict apps that keep sending high volume while limited. Source: introduction

## 6. Pagination, filtering, incremental sync

- page and per_page; default 25, max 100. Link header with rel prev, next, first, last. X-Total-Count header gives the total. Source: https://dev.freeagent.com/docs/introduction
- updated_since (ISO 8601) exists on: contacts, invoices, credit notes, bills, bank transaction explanations, bank transactions, journal sets, practice clients. Sources: the pages for each object.
- No updated_since documented on: categories, price list items, projects, tracking groups.
- sort with updated_at (prefix "-" for descending) on contacts, invoices, credit notes, price list items, projects.
- Deleted records: NOT STATED IN DOCS (pages checked: contacts, invoices, bills, bank_transactions, changes).

## 7. Webhooks

- NOT STATED IN DOCS (pages checked: /docs/, introduction, changes, how-to_guides). No webhook page is in the docs index.

## 8. Errors

- 429 as in section 5. Success codes seen: 200 (read, update, delete), 201 with Location header (create), 204 (account lock changes). Sources: object pages.
- Bank statement upload: 200 means received not imported; 400 malformed or missing attribute; 404 wrong URL or bank account; 406 statement missing or empty. Source: https://dev.freeagent.com/docs/bank_transactions
- Error body shape and full status list: NOT STATED IN DOCS (pages checked: introduction, using_curl, account_locks).

## 9. Data conventions

- Ids are URLs: every object has a "url" attribute described as the unique identifier; references to other objects are URLs (contact, category, bank_account, paid_invoice). Source: contacts, invoices, bank_transaction_explanations pages.
- Path ids :id are used in URLs, but categories use :nominal_code. Source: https://dev.freeagent.com/docs/categories
- Dates YYYY-MM-DD; timestamps UTC; updated_since ISO 8601, example 2025-03-15T09:00:00.000Z. Sources: contacts, company.
- Decimals: JSON examples show decimals as strings (for example "10.99"). Sources: price_list_items, projects.
- Currency: three letter ISO 4217; 97 codes listed (includes GBP, USD, EUR, AUD, CAD, and others). Source: https://dev.freeagent.com/docs/currencies
- Create and update bodies use a root element named after the object (for example contact, bill). Update sends only changed attributes. Sources: object pages.
- Nested item deletion on update: item "id" or "url" plus _destroy. Sources: invoices, bills.
- XML must escape & < > " '. Source: introduction

## 10. Objects

### a. Company
- GET /v2/company (Time), GET /v2/company/business_categories, GET /v2/company/tax_timeline (Tax, Accounting and Users). No write operations documented. Source: https://dev.freeagent.com/docs/company
- Fields: url, id (Integer), name, subdomain, type, currency (base accounting currency), mileage_units, company_start_date, trading_start_date, first_accounting_year_end, annual_accounting_periods (array of starts_on, ends_on), freeagent_start_date, address fields, company_registration_number, short_date_format, sales_tax_name, sales_tax_registration_number, sales_tax_effective_date, sales_tax_rates (array), sales_tax_is_value_added, cis_enabled, cis_contractor, locked_attributes, created_at, updated_at.
- UK VAT only: vat_first_return_period_ends_on, initial_vat_basis (Invoice, Cash), initially_on_frs, initial_vat_frs_type, sales_tax_deregistration_effective_date.
- US and Universal only: second_sales_tax_name, second_sales_tax_rates, second_sales_tax_is_compound.
- sales_tax_registration_status appears in examples (Registered, De-registered); no full value list. NOT STATED IN DOCS.

### b. Categories (chart of accounts)
- GET /v2/categories (returns admin_expenses_categories, cost_of_sales_categories, income_categories, general_categories), ?sub_accounts=true, GET/PUT/DELETE /v2/categories/:nominal_code, POST /v2/categories. Minimum access My Money. Source: https://dev.freeagent.com/docs/categories
- Fields: url, description, nominal_code (String), group_description, auto_sales_tax_rate, allowable_for_tax (Boolean), tax_reporting_name, and for sub accounts bank_account, capital_asset_type, stock_item, hire_purchase, user (URIs). Sub accounts have "-" in the code (for example 602-1).
- Groups and ranges: income 001-049, cost_of_sales 096-199, admin_expenses 200-399, current_assets 671-720, liabilities 731-780, equities 921-960.
- Update only when the category has no items; delete only user-created categories with no items.
- Codes noted elsewhere: 750-x bank accounts, 900-910 users, 681 trade debtors, 796 trade creditors, 601-607 capital assets, 609-x stock. Source: categories, journal_sets, trial_balance pages.
- An explicit asset/liability/equity "type" field: NOT STATED IN DOCS; only category_group on create.

### c. Contacts
- GET/POST /v2/contacts, GET/PUT/DELETE /v2/contacts/:id. Min access Time; address, email, phone fields need Contacts & Projects. Source: https://dev.freeagent.com/docs/contacts
- Fields: url, first_name, last_name, organisation_name (name required if no first and last), email, billing_email, phone_number, mobile, address1-3, town, region, postcode, country, status (Active, Hidden), default_payment_terms_in_days, charge_sales_tax (Auto, Always, Never), sales_tax_registration_number, locale, account_balance, CIS fields, created_at, updated_at.
- Filters: view (all, active, clients, suppliers, active_projects, completed_projects, open_clients, open_suppliers, hidden), sort (name, created_at, updated_at), updated_since.
- Customer or supplier flag as a field: NOT STATED IN DOCS (only the view filters clients and suppliers).

### d. Price list items
- GET/POST /v2/price_list_items, GET/PUT /v2/price_list_items/:id; delete is documented as DELETE /v2/price_list_item/:id (singular). Min access Invoices, Estimates and Files. Source: https://dev.freeagent.com/docs/price_list_items
- Fields: url, code, quantity, item_type (Hours, Days, Weeks, Months, Years, Products, Services, Training, Expenses, Comment, Bills, Discount, Credit, VAT, Stock), description, price, vat_status (UK: out_of_scope, reduced, standard, zero), sales_tax_rate, second_sales_tax_rate, category, stock_item. sort: created_at, code, updated_at.

### e. Sales tax rates
- No sales tax rate collection. Rates live on the company (sales_tax_rates array) and are sent as sales_tax_rate on items. Sources: company, sales_tax pages.
- GET /v2/ec_moss/sales_tax_rates with country and date returns percentage and band. Source: https://dev.freeagent.com/docs/sales_tax
- sales_tax_status values: TAXABLE, EXEMPT, OUT_OF_SCOPE. manual_sales_tax_amount overrides the rate on bills and expenses.

### f. Invoices
- GET/POST /v2/invoices, GET/PUT/DELETE /v2/invoices/:id, GET /v2/invoices/:id/pdf (base64), POST /:id/duplicate, POST /:id/send_email, POST /:id/direct_debit. Min access Estimates and Invoices. Source: https://dev.freeagent.com/docs/invoices
- Transitions: PUT /v2/invoices/:id/transitions/mark_as_sent (also reopens cancelled), mark_as_scheduled, mark_as_draft, mark_as_cancelled, convert_to_credit_note. Status is changed only through transitions. Create always makes a Draft.
- Status values: Draft, Scheduled To Email, Open, Zero Value, Overdue, Paid, Overpaid, Refunded, Written-off, Part written-off.
- Filters: view (all, recent_open_or_overdue, open, overdue, open_or_overdue, draft, paid, scheduled_to_email, thank_you_emails, reminder_emails, last_N_months), updated_since, sort, nested_invoice_items=true, contact, project.
- Required: contact, dated_on, payment_terms_in_days. Other fields: reference, due_on, currency, exchange_rate, net_value, sales_tax_value, total_value, paid_value, due_value, discount_percent, ec_status, place_of_supply, bank_account, invoice_items, paid_on, written_off_date.
- Item fields: item_type, quantity, description (required), price, sales_tax_rate, sales_tax_status (TAXABLE, EXEMPT), category, project, stock_item, position.

### g. Credit notes
- GET/POST /v2/credit_notes, GET/PUT/DELETE /:id, /:id/pdf, POST /:id/send_email, PUT /:id/transitions/mark_as_sent, mark_as_draft. Source: https://dev.freeagent.com/docs/credit_notes
- Status: Draft, Open, Overdue, Refunded, Written-off. The mark_as_cancelled endpoint was removed 2 October 2024 (changes page).
- Fields mirror invoices; items are credit_note_items; extra: refunded_value, refunded_on. Filters: view, updated_since, sort, nested_credit_note_items, contact, project.
- Credit note allocation to invoices is a separate page (Credit Note Reconciliations, /docs/credit_note_reconciliations); not read.

### h. Bills
- GET/POST /v2/bills, GET/PUT/DELETE /v2/bills/:id. Min access Bills. Source: https://dev.freeagent.com/docs/bills
- Status: Zero Value, Open, Paid, Overdue, Refunded; derived from bank transaction explanations. No transitions.
- Filters: view (all, open, overdue, open_or_overdue, open_or_overdue_payments, open_or_overdue_refunds, paid, recurring, hire_purchase, cis), from_date, to_date, updated_since, nested_bill_items, contact, project.
- Required: contact, reference, dated_on, due_on, bill_items (max 40). Other: payment_reference (max 18 chars, added 24 November 2026), currency, total_value, due_value, net_value, sales_tax_value, exchange_rate, ec_status, comments, project, attachment (max 5MB, one object).
- Item: category (required), description, total_value or total_value_ex_tax, sales_tax_rate, sales_tax_status, manual_sales_tax_amount, unit, quantity, project, stock_item.

### i. Payments (bank transaction explanations)
- GET/POST /v2/bank_transaction_explanations, GET/PUT/DELETE /:id. Min access Banking. Source: https://dev.freeagent.com/docs/bank_transaction_explanations
- List needs bank_account; filters from_date, to_date, updated_since.
- An invoice receipt sets paid_invoice (URL); a bill payment sets paid_bill (URL); foreign_currency_value when the document is in a foreign currency; category is not needed for these. Credit note refunds use paid_invoice as well (per the attribute section).
- Fields: bank_account or bank_transaction (one required), dated_on, gross_value, description, category, type (read-only), transfer_bank_account, paid_user, project, tracking_group_labels, attachments (read-only, array of urls since 1 December 2026), is_locked.
- Invoice payments are recorded only this way; there is no separate payment endpoint in the index. (Inference from the docs index and the page; no page says it outright.)

### j. Journal sets
- GET/POST /v2/journal_sets, GET/PUT/DELETE /:id, GET /v2/journal_sets/opening_balances. Min access Tax, Accounting and Users. Source: https://dev.freeagent.com/docs/journal_sets
- Filters: from_date, to_date, updated_since, tag.
- Fields: dated_on, description, tag, journal_entries (category, debit_value, user, stock_item, stock_altering_quantity, capital_asset_type, contact, property). Credits are negative debit values (transactions page states credit values are negative; journal page does not state this). Entries must balance and share a date. Bank account journaling is no longer possible.

### k. Bank accounts, transactions, explanations
- Bank accounts: GET/POST /v2/bank_accounts, GET/PUT/DELETE /:id; view standard_bank_accounts, credit_card_accounts, paypal_accounts. Fields: name, type (StandardBankAccount, CreditCardAccount, EcommerceAccount settable), currency, opening_balance, current_balance, status (active, hidden), is_primary, is_personal, bank_name, account_number, sort_code, iban, bic. Min access Banking. Source: https://dev.freeagent.com/docs/bank_accounts
- Bank transactions: GET /v2/bank_transactions?bank_account=..., GET /:id, DELETE (documented singular /v2/bank_transaction/:id), POST /v2/bank_transactions/statement (array or OFX/QIF/CSV file). Filters from_date, to_date, updated_since, view (all, unexplained, explained, manual, imported, marked_for_review), last_uploaded. Fields: amount, dated_on, description, full_description, unexplained_amount, is_manual, transaction_id, bank_transaction_explanations. Source: https://dev.freeagent.com/docs/bank_transactions
- Statement import is deduplicated on same date, amount and description. Delete allowed only when no explanations.
- Explanations: see item i.

### l. Currencies and exchange rates
- The Currencies page lists codes only; no endpoint. Source: https://dev.freeagent.com/docs/currencies
- Exchange rate appears as a field (exchange_rate) on invoices, credit notes, bills. A rates endpoint: NOT STATED IN DOCS (pages checked: currencies).

### m. Projects and tracking
- Projects: GET/POST /v2/projects, GET/PUT/DELETE /:id. Min access Contacts and Projects. Fields: contact, name, status (Active, Completed, Cancelled, Hidden), currency, budget, budget_units (Hours, Days, Monetary), normal_billing_rate, billing_period, starts_on, ends_on. Filters view, sort, nested, contact. Source: https://dev.freeagent.com/docs/projects
- Tracking groups: GET /v2/tracking_groups, GET /:id (read only), min access My Money. Fields name (max 50 chars), status (active, hidden), labels. Labels apply only to bank transaction explanations and expenses, via tracking_group_labels. Endpoint added 11 November 2026. Source: https://dev.freeagent.com/docs/tracking_groups

### n. Attachments
- GET and DELETE /v2/attachments/:id. Fields: url, content_src, content_src_medium, content_src_small, expires_at, content_type, file_name, file_size, description. Source: https://dev.freeagent.com/docs/attachments
- Bank transaction explanation attachments: GET/POST/PUT/DELETE /v2/bank_transaction_explanations/:id/attachments; max 10 per call, 50 per explanation; request fields data (base64), file_name, content_type, description. Source: https://dev.freeagent.com/docs/bank_transaction_explanation_attachments
- Bills accept one attachment object, max 5MB. Invoice and credit note emails: attachments max 5MB each.

## 11. Reports

- Trial balance: GET /v2/accounting/trial_balance/summary (from_date, to_date) and /summary/opening_balances. Fields category, nominal_code, display_nominal_code, name, total. Source: https://dev.freeagent.com/docs/trial_balance
- Balance sheet: GET /v2/accounting/balance_sheet (as_at_date) and /balance_sheet/opening_balances. Values rounded to integers. Source: https://dev.freeagent.com/docs/balance_sheet
- Profit and loss: GET /v2/accounting/profit_and_loss/summary (from_date, to_date, accounting_period like 2022/23); periods 12 months or less. Source: https://dev.freeagent.com/docs/profit_and_loss
- Account entries: GET /v2/accounting/transactions (from_date, to_date, nominal_code) and /:id; fields dated_on, category, nominal_code, debit_value (credits negative), source_item_url, foreign_currency_data. Source: https://dev.freeagent.com/docs/transactions
- All four need Tax, Accounting & Users.
- Aged debtors and aged creditors: NOT STATED IN DOCS (pages checked: docs index lists none). Cashflow (/docs/cashflow) exists in the index; not read.

## 12. Known gaps and quirks

- Docs show delete paths in the singular for price list items and bank transactions. Sources: price_list_items, bank_transactions.
- Docs examples contain inconsistent JSON and XML (typos, mismatched tags). Sources: categories, bills, projects, trial_balance.
- Bank transaction explanation singular "attachment" attribute removed 1 December 2026; use attachments endpoints. Source: https://dev.freeagent.com/docs/changes
- Sandbox company setup must be completed or errors occur. Source: quick_start
- EC Goods and EC Services invalid for Great Britain documents dated 1/1/2021 or later; Reverse Charge valid only from then. Source: invoices, bills pages
- Account locks: PUT/DELETE /v2/account_locks, user lock only, Full Access. Source: https://dev.freeagent.com/docs/account_locks
- Sub-account nominal codes (for example 750-x) need display_nominal_code in reports. Source: trial_balance
- Mixed-type fields: allowable_for_tax returned as string "true" in one example. Source: categories

## 13. Official SDKs

- NOT STATED IN DOCS (pages checked: /docs/, how-to_guides, using_curl). Only curl examples exist.

## 14. Sources

- https://dev.freeagent.com/docs/
- https://dev.freeagent.com/docs/quick_start
- https://dev.freeagent.com/docs/introduction
- https://dev.freeagent.com/docs/oauth
- https://dev.freeagent.com/docs/accountancy_practice_api
- https://dev.freeagent.com/docs/versioning
- https://dev.freeagent.com/docs/changes
- https://dev.freeagent.com/docs/api_terms
- https://dev.freeagent.com/docs/rotating_client_secrets
- https://dev.freeagent.com/docs/using_curl
- https://dev.freeagent.com/docs/account_locks
- https://dev.freeagent.com/docs/how-to_guides
- https://dev.freeagent.com/docs/company
- https://dev.freeagent.com/docs/categories
- https://dev.freeagent.com/docs/contacts
- https://dev.freeagent.com/docs/price_list_items
- https://dev.freeagent.com/docs/sales_tax
- https://dev.freeagent.com/docs/invoices
- https://dev.freeagent.com/docs/credit_notes
- https://dev.freeagent.com/docs/bills
- https://dev.freeagent.com/docs/bank_transaction_explanations
- https://dev.freeagent.com/docs/bank_transaction_explanation_attachments
- https://dev.freeagent.com/docs/journal_sets
- https://dev.freeagent.com/docs/bank_accounts
- https://dev.freeagent.com/docs/bank_transactions
- https://dev.freeagent.com/docs/currencies
- https://dev.freeagent.com/docs/projects
- https://dev.freeagent.com/docs/attachments
- https://dev.freeagent.com/docs/tracking_groups
- https://dev.freeagent.com/docs/trial_balance
- https://dev.freeagent.com/docs/balance_sheet
- https://dev.freeagent.com/docs/profit_and_loss
- https://dev.freeagent.com/docs/transactions
