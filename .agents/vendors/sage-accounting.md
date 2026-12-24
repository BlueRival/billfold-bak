# Sage Accounting API (fact sheet)

Sage Accounting was named Sage Business Cloud Accounting. It is not Sage Intacct (`sage-intacct.md`).

## Still not stated in official sources

Pages checked are named by the ids of the next section.

- NOT STATED IN DOCS (checked: AUTH; its last part was not read): an OAuth token revoke endpoint.
- NOT STATED IN DOCS (checked: OVERVIEW, BEST, CODES): the response headers of a 429 (`Retry-After` or others).
- NOT STATED IN DOCS (checked: OVERVIEW, BEST, FAQ): webhooks.
- NOT STATED IN DOCS (checked: LEDGER-ENTRIES): a `deleted_since` filter on ledger entries. The field `deleted` exists.
- NOT STATED IN DOCS (checked: TRIAL-BALANCE): whether debit and credit of a period include the opening balance (the
  sample suggests they do not), and which accounts are left out.
- NOT STATED IN DOCS (checked: FINANCIAL): the month and day the fiscal year starts, as a field. `year_end_date` is a
  full date.
- NOT STATED IN DOCS (checked: JOURNALS): how a change to a posted journal shows. There is no update, only delete and
  reissue.
- The rate limits are stated per app in OVERVIEW and BEST. CODES says a change to limits per user, business or client is
  planned.
- NOT FETCHED: products, services, bank accounts, business exchange rates, attachments, analysis types, opening
  balances, corrections and the EU pages; the list of ledger account types and their meaning; the full specification
  file.

## Where the facts come from

Official pages on developer.sage.com, read in a browser on 2026-12-23. The site does not answer plain HTTP clients with
its text. Guides are under `https://developer.sage.com/accounting/docs/v1.0.0/guides/learning/`, reference pages under
`https://developer.sage.com/accounting/apis/sagebusinesscloudaccounting/3.1.0/accounting/groups/`. Each reference page
also exists with `.md` at its end, which holds the OpenAPI definition of the group.

| Id             | Page                                                   |
| -------------- | ------------------------------------------------------ |
| AUTH           | `authenticating/authentication`                        |
| OVERVIEW       | `key-concepts/overview`                                |
| BEST           | `key-concepts/best-practices`                          |
| IDEMPOTENCY    | `key-concepts/idempotency`                             |
| CODES          | `key-concepts/response-codes`                          |
| FAQ            | `key-concepts/faq`                                     |
| PAGING         | `response-efficiencies/pagination`                     |
| FILTERING      | `response-efficiencies/filtering`                      |
| LEDGER-ACCOUNTS | `chart-of-accounts/tags/ledger-accounts` (reference)  |
| CONTACTS       | `contacts/tags/contacts` (reference)                   |
| SALES          | `sales-transactions/tags/sales-invoices` and `sales-credit-notes` (reference) |
| PURCHASES      | `purchase-transactions/tags/purchase-invoices` and `purchase-credit-notes` (reference) |
| PAYMENTS       | `payments-and-receipts/tags/contact-payments` and `contact-allocations` (reference) |
| JOURNALS       | `transactions/tags/journals` (reference)               |
| LEDGER-ENTRIES | `transactions/tags/ledger-entries` (reference)         |
| TRANSACTIONS   | `transactions/tags/transactions` (reference)           |
| TAX-RATES      | `taxes/tags/tax-rates` (reference)                     |
| FINANCIAL      | `settings/tags/financial-settings` (reference)         |
| BUSINESSES     | `user-accounts/tags/businesses` (reference)            |
| TRIAL-BALANCE  | `reporting/tags/trial-balance` (reference)             |

## 1. Product and API identity

- REST, JSON only: any other content type gets 415. Source: CODES
- Version 3.1, in the path. Base URL `https://api.accounting.sage.com/v3.1`. Source: LEDGER-ENTRIES
- Markets: Canada, United Kingdom, Ireland. Each reference page lists the countries and editions it works in. Editions:
  Start, Standard, Plus; Standard exists in the United Kingdom and Ireland only. Sources: LEDGER-ENTRIES, BEST
- The edition is on the business: `subscriptions[]` with `id` (`START`, `MICRO`, `ACCOUNTS`, `ACCOUNTING_10`,
  `ACCOUNTING`) and `active`. Source: BEST
- Start has no payments on account, no refunds and no foreign currency. Source: `key-concepts` page on the differences
  between Accounting and Start

## 2. Developer access

- Apps are registered in the developer self-service site. Source: OVERVIEW
- No sandbox. Tests need a trial business: 30 days, extended by 12 months through a form. Trials can be made for the
  United Kingdom only, not for Canada or Ireland. Source: FAQ

## 3. Authentication

- OAuth 2.0 authorization code only. Authorize: `https://www.sageone.com/oauth2/auth/central?filter=apiv3.1` with
  `client_id`, `response_type=code`, `redirect_uri`, `scope` (`readonly` or `full_access`), `state`, and optional
  `country` (`ca`, `gb`, `ie`), `locale` and PKCE with S256. Source: AUTH
- The code works once and for 60 seconds. Source: AUTH
- Token: `POST https://oauth.accounting.sage.com/token`, form body, client id and secret in the body. Source: AUTH
- Access token 300 seconds. Refresh token 31 days (2,678,400 seconds). Every refresh returns a new refresh token. Each
  is up to 2,048 bytes long. Source: AUTH
- A token request with a wrong client gets 400 `invalid_client`; an expired code or refresh token 400 `invalid_grant`.
  Source: BEST
- 401 with `$dataCode` `AccessTokenExpiredError`: refresh. Any other 401: the user must sign in again. Source: CODES

## 4. Tenancy

- One sign-in reaches every business of the user. `GET /businesses` lists them. Source: BEST
- The header `X-Business` with the business id chooses the business. Without it the call goes to the user's lead
  business, which can change. Every answer but those of `/businesses` and `/user` names the business it used in the same
  header. Source: BEST
- Changes are recorded under the initials of the signed-in user. Source: BEST

## 5. Rate limits

- Per app: 1,296,000 requests a day and 150 at the same time. Over the limit: 429, and it can last up to 24 hours.
  Sources: BEST, CODES
- Do not create records with generated numbers in parallel; contacts are named as one such endpoint. Source: BEST
- The gateway gives up after 45 seconds with 504. Source: CODES

## 6. Pagination, filtering, incremental sync

- `page` and `items_per_page` (default 20, at most 200). A page number past the end answers with the last page, so the
  end is known from `$next` being null, not from an empty page. Source: PAGING
- Answer: `$total`, `$page`, `$next`, `$back`, `$itemsPerPage`, `$items`. The page of BEST shows `$items_per_page`
  instead. Sources: PAGING, BEST
- A list gives only `id`, `displayed_as` and `$path` of each record, unless `attributes` names more or is `all`.
  Sources: LEDGER-ENTRIES, BEST
- `updated_or_created_since` (inclusive) on every list used here. `deleted_since` on contacts, sales and purchase
  invoices and credit notes, contact payments, contact allocations and journals; not on ledger accounts, tax rates,
  ledger entries or transactions. Sources: FILTERING and the reference pages
- `from_date` and `to_date` on documents, payments, ledger entries and transactions. Source: the reference pages

## 7. Webhooks

- NOT STATED IN DOCS (checked: OVERVIEW, BEST, FAQ).

## 8. Errors

- Body: a list of `{ $severity, $dataCode, $message, $source }`. Source: CODES
- Statuses: 200, 201, 204, 401, 403, 404, 405, 415, 422 (invalid data), 429, 500, 503, 504. Sources: CODES, BEST
- A 500 on a POST can still have created the record. Source: BEST

## 9. Data conventions

- Ids are 32 character strings. A reference to another record is `{ id, displayed_as, $path }`, and is written as
  `<name>_id`. Source: the reference pages
- Amounts are strings in the sample answers (`"804.39"`) and numbers in the definitions. Sources: TRIAL-BALANCE,
  LEDGER-ENTRIES
- Request bodies have one root named after the record, for example `contact_payment`. Source: FAQ
- The caller computes tax: a line without `tax_amount` has no tax. Source: `key-concepts` page on line items
- Repeat protection: `idempotency_id` in the body of a POST or PUT, 32 characters without hyphens, honored for 7 days.
  Off unless sent. Sources: IDEMPOTENCY, BEST

## 10. Objects

A star marks what a create must have.

- Business: `GET /businesses`, `GET /businesses/{key}`. Fields include `name`, `country`, `subscriptions`. Source:
  BUSINESSES
- Financial settings: `GET /financial_settings`: `base_currency`, `accounting_type` (sample `accrual`),
  `year_end_date`, `year_end_lockdown_date`, `accounts_start_date`, `multi_currency_enabled`. Source: FINANCIAL
- Ledger accounts: list, read, create, update; no delete. Create: `ledger_account_type_id`\*, `included_in_chart`\*,
  `name`\*, `display_name`\*, `nominal_code`\*. Also `ledger_account_group`, `ledger_account_classification`,
  `is_control_account`, `visible_in_*`. `show_balance_details=true` adds the balance. Source: LEDGER-ACCOUNTS
- Contacts: list, read, create, update, delete. One record with `contact_types` (customer, vendor). Create: `name`\*,
  `contact_type_ids`\*, optional `currency_id`, `main_address`, `main_contact_person`, `reference`. Source: CONTACTS
- Sales invoices and sales credit notes: list, read, create, update, `DELETE` with `void_reason`, and
  `POST /{key}/release`, which posts a draft. Create: `contact_id`\*, `date`\*, `invoice_lines`\* or
  `credit_note_lines`\*. `DRAFT` can be set at creation only. Source: SALES
- Purchase invoices and purchase credit notes: the same operations. Create of an invoice: `contact_id`\*, `date`\*,
  `due_date`\*, `invoice_lines`\*. The reference lists `status_id` and `release`, while the guide on invoices says a
  purchase invoice has no draft. Source: PURCHASES
- Payments: `contact_payments`: `transaction_type_id`\* (`CUSTOMER_RECEIPT`, `CUSTOMER_REFUND`, `VENDOR_PAYMENT`,
  `VENDOR_REFUND`), `contact_id`\*, `bank_account_id`\*, `date`\*, `total_amount`\*, `allocated_artefacts`. The part not
  allocated is a payment on account. Source: PAYMENTS
- Allocations: `contact_allocations` (`CUSTOMER_ALLOCATION` and the vendor one): a list of artefacts whose amounts add
  up to zero, credits negative. Sources: PAYMENTS, FAQ
- `show_payments_allocations=true` on a document lists what was paid or allocated against it. Source: FAQ
- Journals: list, read, create, delete, `POST /{key}/reissue`; no update. Create: `date`\*, `reference`\*,
  `journal_lines`\*. Source: JOURNALS
- Ledger entries (read only): `date`, `debit`, `credit`, `ledger_account`, `transaction`, `contact`, `deleted`,
  `description`, `journal_code`. Filters: account, transaction, transaction type, dates. Source: LEDGER-ENTRIES
- Transactions (read only): `date`, `reference`, `total`, `transaction_type`, `origin` (the document), `deleted`.
  Source: TRANSACTIONS
- Tax rates: list, read, create, update, delete; the list takes a `date`, and `include_historical_data`. Source:
  TAX-RATES

## 11. Reports

- Trial balance: `GET /trial_balance` with `from_date` and `to_date`, both required. Each account has
  `opening_balance`, `closing_balance` (each with `debit` and `credit`), `debit` and `credit`. Source: TRIAL-BALANCE
- The Reporting group holds no other report. General ledger comes from ledger entries; the rest has to be computed.
  Source: the page of the group `reporting`

## 12. Known gaps and quirks

- A page number past the end repeats the last page (section 6).
- The access token lives five minutes, so a long read refreshes several times, and each refresh replaces the refresh
  token (section 3).
