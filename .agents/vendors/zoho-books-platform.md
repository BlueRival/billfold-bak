# Zoho Books API v3: platform facts (sections 1-9, 11-14; section 10 done by another worker)
NSD = NOT STATED IN DOCS. Items marked (FP) come from the first pass and were not re-read in this pass.

## 1. Product and API identity
- Zoho Books REST API v3; JSON; OAuth 2.0 (https://www.zoho.com/books/api/v3/introduction/). Root endpoint: https://www.zohoapis.com/books/v3
- Data center domains, introduction page, "There are 9 different domains for Zoho Books' APIs":
  US .com https://www.zohoapis.com/books/ ; EU .eu https://www.zohoapis.eu/books/ ; India .in https://www.zohoapis.in/books/ ; Australia .com.au https://www.zohoapis.com.au/books/ ; Japan .jp https://www.zohoapis.jp/books/ ; Canada .ca https://www.zohoapis.ca/books/ ; China .com.cn https://www.zohoapis.com.cn/books/ ; Saudi Arabia .sa https://www.zohoapis.sa/books/ ; UAE .ae https://www.zohoapis.ae/books/
- Page note: "The APIs on this page are for organizations in Zoho Books that are hosted on the .com domain" (replace .com for other DCs).
- Accounts-server (OAuth) domains. Source A, https://www.zoho.com/accounts/protocol/oauth/multi-dc.html (table Data Center / Server URL): US accounts.zoho.com; EU accounts.zoho.eu; IN accounts.zoho.in; AU accounts.zoho.com.au; JP accounts.zoho.jp; CA https://accounts.zohocloud.ca; SA accounts.zoho.sa; UK accounts.zoho.uk. That page does not mention .ae and gives no zohoapis domains; it says the full list is at https://accounts.zoho.com/oauth/serverinfo.
  Source B, GET https://accounts.zoho.com/oauth/serverinfo (live response, 2026-12-12): {"result":"success","locations":{"eu":"https://accounts.zoho.eu","inec":"https://accounts.zohohq.in","ae":"https://accounts.zoho.ae","au":"https://accounts.zoho.com.au","sg":"https://accounts.zoho.sg","in":"https://accounts.zoho.in","jp":"https://accounts.zoho.jp","uk":"https://accounts.zoho.uk","ca":"https://accounts.zohocloud.ca","sa":"https://accounts.zoho.sa","us":"https://accounts.zoho.com"}}
  So accounts servers exist for .ae and .sa. Note: China (.com.cn) accounts server is in neither source A nor B (accounts.zoho.com.cn: NSD in pages read). Books API domain list has 9 entries (incl. China, no UK/SG); accounts list has UK, SG, and "inec" with no Books API domain listed. The mapping of accounts location to Books API domain for UK/SG/inec is NSD; at runtime the token response returns api_domain (oauth page).
- Sandbox base URL: NSD (see 2).
- Response envelope: {"code":0,"message":"success", ...}.
- Machine-readable spec: introduction page has "Download Zoho Books OpenAPI Document" -> https://www.zoho.com/books/api/v3/openapi-all.zip (downloaded, 372,836 bytes; 47 OpenAPI 3.0.0 YAML files, one per module: bank-accounts, bank-rules, bank-transactions, base-currency-adjustment, bills, categories, chart-of-accounts, contact-persons, contacts, credit-notes, currency, custom-modules, customer-debit-notes, customer-payments, delivery-challans, estimates, expenses, fixed-assets, integration, invoices, items, journals, locations, opening-balance, organizations, pricelists, projects, purchase-order, purchase-returns, recurring-bills, recurring-expenses, recurring-invoices, registers, reporting-tags, retainer-invoices, sales-order, sales-receipt, self-billed-invoices, tasks, taxes, time-entries, transaction-locking, users, vendor-credits, vendor-payments, web-tabs). Each has servers url https://www.zohoapis.com/books/v3. No single merged file; no yml for reports or webhooks.

## 2. Developer access
- Register a client in the Zoho Developer Console (types: Server-based, Client-based, Mobile, Non-browser, Self Client) (FP; oauth page Step 1). [YAML: NOT COVERED]
- Free sandbox / developer account: NOT STATED IN DOCS. Checked: /books/api/v3/introduction/, /oauth/, /errors/, /pagination/ (searched for "sandbox", "developer account", "test org": no hits); all 47 OpenAPI yml files (grep sandbox: no hits). Only sandbox found in official help: India e-invoicing sandbox (https://www.zoho.com/in/books/help/e-invoicing/einvoicing-sandbox.html, seen only as a search result title, not read) which is a separate India e-invoicing feature, not an API sandbox.
- Partner approval, certification or app review before production use: NOT STATED IN DOCS (same pages checked). No fees for API access are stated either; the only plan dependence stated is the daily call limit (section 5).
- Partner rules and fees (Zoho partner / marketplace program): NOT STATED IN the Books API docs; not researched on zoho.com partner pages.
- Official MCP server (found via plugin repo): https://books.zohomcp.com/mcp/message (zoho/zohobooks-antigravity-plugin README). Not an API requirement.

## 3. Authentication (https://www.zoho.com/books/api/v3/oauth/, re-read this pass unless marked FP)
- OAuth 2.0 authorization code grant. Header: "Authorization: Zoho-oauthtoken {access_token}" (Strictly follow this format); "The access Token can be passed only in the header and cannot be passed in the request param".
- Authorize: GET {Accounts_URL}/oauth/v2/auth; mandatory client_id, response_type=code, redirect_uri, scope; optional access_type (offline|online; default online, offline gives refresh token). Sample scope "ZohoBooks.invoices.READ". Redirect returns code, location, accounts-server.
- Token: POST {Accounts_URL}/oauth/v2/token (FP: params in query string). Refresh: same endpoint, grant_type=refresh_token (FP). Revoke: https://accounts.zoho.com/oauth/v2/token/revoke?token={refresh_token} (domain specific). [YAML: NOT COVERED; securitySchemes list only implicit flow with authorizationUrl https://accounts.zoho.com/oauth/v2/auth, no tokenUrl (openapi-all.zip any file)]
- Scope format ZohoBooks.<module>.<CREATE|READ|UPDATE|DELETE|ALL> (FP). Modules (FP): contacts, settings, estimates, invoices, customerpayments, creditnotes, projects, expenses, salesorders, purchaseorders, bills, debitnotes, vendorpayments, banking, accountants. [YAML: CONFIRMED format ZohoBooks.<module>.<CREATE|UPDATE|READ|DELETE> and all 15 modules listed; YAML adds items, fixedasset, deliverychallans, purchasereturns, categories, custommodules; suffix ALL not in YAML (openapi-all.zip chart-of-accounts.yml, invoices.yml, etc.)]
- Token Validity section (verbatim, re-read):
  - Grant token: one-time; Self Client 3 minutes by default, extendable; other clients 2 minutes. "a maximum of 10 grant tokens in a span of 10 minutes per client ID"; then "access_denied".
  - Access token: "Each access token is valid for one hour." Max 15 active per refresh token; 16th invalidates oldest ("INVALID_OAUTHTOKEN"). Max 10 access tokens from a refresh token per 10 minutes, then "Access Denied".
  - Refresh token: "do not expire until a user revokes them". Max 20 per user; 21st invalidates oldest. No rotation stated (refresh response issues no new refresh token; FP). [YAML: NOT COVERED]
  - Refresh token deleted when: revoked in Connected Apps; revoked via revoke endpoint; password change with web session removal.
- Multi DC: enable "Multi DC" for the client in Developer Console (Settings); call /oauth/v2/token on the accounts-server named in the auth redirect; the code exists only in that DC. Client ID is common across DCs; secret may be shared or unique per DC (multi-dc.html).

## 4. Tenancy
- (FP) A business is an "organization"; organization_id is required on every request as query parameter; obtained from GET /organizations (scope ZohoBooks.settings.READ). One token reaches all organizations of the user; organizations are independent. Multi-entity/subsidiary/consolidation concept: NSD. Introduction page quote (re-read): "If you have multiple businesses, you simply set each of those up as an individual organization. Each organization is an independent Zoho Books Organization with it's own organization ID, base currency, time zone, language, contacts, reports, etc." [YAML: CONFIRMED organization_id is a required query parameter (openapi-all.zip invoices.yml components.parameters.organization_id); one-token-many-orgs NOT COVERED]
- Organization must be called on the API host of its DC.

## 5. Rate limits and concurrency (introduction page, re-read)
- "You can make 100 requests per minute per organization."
- Daily per plan: Free 1000; Standard 2000; Professional 5000; Premium 10000; Elite 10000; Ultimate 10000 requests/day.
- Concurrent calls per organization: Free 5; Paid 10 (soft limit).
- Exceeding: HTTP 429. Daily body: {"code":45,"message":"The API call for this organization has exceeded the maximum call rate limit of 1000."}. Concurrency body: {"code":1070,"message":"You have reached the maximum number of in process requests allowed. Kindly try again after some time."} Per-minute block message (code 44, "blocked ... maximum number of requests per minute") is from the first pass (FP).
- Retry-After or other rate-limit headers (X-Rate-Limit-*): NOT STATED IN DOCS. Checked introduction, errors, pagination, oauth pages (no "retry" or "x-rate" text) and all 47 OpenAPI files (only "sendretrysms" matched). Live response headers of an unauthenticated GET https://www.zohoapis.com/books/v3/organizations (405) showed no rate-limit headers, but that is not evidence for 429 responses.
- Per-minute limit: stated once, 100/min/org, same for all plans.
- Webhook delivery limits are separate (section 7).

## 6. Pagination, filtering, incremental sync
- Pagination page (https://www.zoho.com/books/api/v3/pagination/): "paginated to 200 items by default"; params page and per_page; response node page_context {page, per_page, has_more_page}. Example: /contacts?page=2&per_page=25.
- Max per_page: invoices OpenAPI (invoices.yml, GET /invoices): per_page "Maximum value is 200", default 10 (schema default 10, page default 1). Other lists say "Number of records to be fetched per page" (39 files/params) or "Default value is 10" with no maximum. Pagination page says 200 is the default page size, which conflicts with invoices.yml default 10. Treat 200 as the only stated maximum; per-resource defaults differ and are NOT STATED consistently.
- last_modified_time as a list filter exists only on some lists. Per OpenAPI (yml, 'name: last_modified_time' in: query), present in: invoices, bills, credit-notes, vendor-credits (2), vendor-payments, estimates, sales-order, purchase-order, customer-debit-notes, recurring-bills, journals, chart-of-accounts, items (2: items and variants), base-currency-adjustment, categories. NOT present in contacts.yml. Semantics, quoted:
  - invoices: "Search invoices modified after a specific time ... Use YYYY-MM-DDTHH:MM:SS-UTC format ... Example : 2023-11-18T02:02:51-0800" (offset form like -0800 or %2B0800).
  - chart-of-accounts: "List accounts modified after the given date and time."
  - journals: "Search the journals using Last Modified Time".
  - items: "Return items modified on or after this UTC datetime."
  Boundary semantics differ per resource ("after" vs "on or after").
- Sort by modified time: invoices sort_column allowed values: customer_name, invoice_number, date, due_date, total, balance, created_time. No last_modified_time sort for invoices. sort_order param exists in several lists: "Allowed values A (ascending), D (descending)" (default A in one file). Other resources' sort_column lists were not individually enumerated this pass; per-resource check needed.
- Filters: per resource (e.g. invoices status, customer_id, date_*, search_text, filter_by, response_option 0-4).
- Deleted records reporting: NOT STATED IN DOCS (no deleted-since filter, tombstone list, or change-data-capture endpoint in introduction, pagination, errors, OAuth pages or in any of the 47 OpenAPI files; grep for deleted/trash found only success-message strings). Some objects have status void or inactive instead of delete.
- Optimistic concurrency (ETag, SyncToken, If-Match, version field): NOT STATED IN DOCS (checked introduction, errors, oauth pages and all OpenAPI files; no ETag/If-Match). last_modified_time is a response field only.

## 7. Webhooks / events
- Not in the API reference navigation (checked nav of /introduction/: Reporting Tags etc., no Webhooks section; no webhook paths in the 47 OpenAPI files).
- Product help (https://www.zoho.com/us/books/help/settings/automation/workflow-actions/webhooks.html): create at Settings > Workflow Actions (Automation) > Webhooks > + New Webhook. HTTP methods PUT, POST (default), DELETE; custom parameters, headers, body type. A webhook runs as an action of a workflow rule (Settings > Workflow Rules > Actions, type Webhooks); "only one webhook per workflow rule". Module and event are chosen in the workflow rule; the page does not list the modules or events.
- Payload: Default Payload "sends all parameters associated with the module as JSON" (full record, not thin); also form-data, x-www-form-urlencoded, Raw with placeholders such as ${INVOICE.INVOICE_TOTAL}. Contact details are shared with the target URL.
- Signature: optional secret token (alphanumeric, 12 to 50 chars, not viewable or editable after creation). Header X-Zoho-Webhook-Signature, HMAC-SHA256, base64. String to sign: query-string params and payload key-values sorted by key, concatenated key then value with no separators; for default/raw JSON the raw JSON is appended. For urlencoded, decode first. Page has JS, Java, Python examples.
- Delivery: success is 2xx within timeout (connect 5 s, read 10 s); default 5 retries of the same payload (handle duplicates); custom retry up to 20 attempts (fixed/additive/multiplicative waits); notification after 20+ consecutive failures; manual retry from Workflow Logs, not counted against daily limit. Daily webhook limit depends on plan; numbers NOT STATED on that page.
- Creation via API: the official docs (API reference, 47 OpenAPI files, help page) do not state it. Indirect evidence: the official Zoho MCP plugin tool list (https://raw.githubusercontent.com/zoho/zohobooks-antigravity-plugin/HEAD/references/mcp-tools.md) names list_webhooks, get_webhook, create_webhook, update_webhook, delete_webhook, resend_webhook, bulk_resend_webhooks, get_webhook_history, list_webhook_histories. This suggests REST endpoints exist but they are undocumented in the v3 reference. Treat as unverified.

## 8. Errors (https://www.zoho.com/books/api/v3/errors/, re-read)
- Body: {"code": <int>, "message": "..."}; 0 = success ("Successfully created."). Examples: 1002 "Invoice does not exist."; 1000 "Internal error".
- HTTP: 200 OK, 201 Created, 400 Bad Request, 401 Unauthorized (Invalid AuthToken), 404 URL Not Found, 405 Method Not Allowed, 429 Rate Limit Exceeded, 500 Internal Error. Full list of "code" values: NOT STATED on the page. OAuth errors named: access_denied, INVALID_OAUTHTOKEN.

## 9. Data conventions
- IDs: numeric strings, described "This value is a set of numeric characters" (e.g. 982000000567001) (OpenAPI).
- Dates: yyyy-mm-dd (OpenAPI invoices: format date). Datetimes: 2013-11-18T02:02:51-0800 style (offset without colon) (invoices.yml last_modified_time example).
- Amounts: numeric in examples (FP: JSON numbers; price_precision per organization). Minor units: not used per examples (FP). [YAML: CONFIRMED numbers (type number, format double/float) and price_precision integer (openapi-all.zip invoices.yml); minor units not used]
- Currency: currency_id, currency_code, exchange_rate ("Exchange rate from bill currency to organization base currency ... 1.0 indicates same as base currency. Required when currency differs", bills.yml). Multi-currency per organization with base currency.
- Time zone: organization time_zone string (FP). [YAML: CONFIRMED organization time_zone string, example PST, 'Time Zone of the Organisation's country' (openapi-all.zip organizations.yml)]
- Optimistic concurrency: NSD (section 6).
- Custom numbering: invoice_number custom needs ignore_auto_number_generation=true (FP). [YAML: CONFIRMED invoice_number text requires ignore_auto_number_generation=true (openapi-all.zip invoices.yml)]

## 11. Reports
- No Reports section in API v3 nav (introduction page nav re-read; no report paths in the 47 OpenAPI files). P&L, balance sheet, trial balance, general ledger, aged AR/AP, cash flow endpoints: NOT STATED IN DOCS. Paths found in OpenAPI that are report-like only: GET /contacts/{contact_id}/profitandloss, /contacts/{contact_id}/statements, /contacts/{contact_id}/vendorstatements/email, GET /chartofaccounts/accounttransactions (FP), /bankaccounts/{id}/statements and /balance(s), /registers.
- GitHub zoho org (repo list checked): no Books reports repo. Official plugin mcp-tools.md lists no report tools. Third-party sources claim /reports/profitandloss, /reports/balancesheet; these are NOT official and unverified, not used. Apideck (third party) states Books publishes no reports endpoint in its OpenAPI bundle, consistent with the zip.

## 12. Known gaps and quirks
- Edition-specific fields (US, CA, UK, IN, GCC, MX, KE, ZA) flagged per field (FP). [YAML: CONFIRMED edition fields e.g. vat_treatment, gst_treatment, tax_treatment, tax_regime in contacts.yml]
- Multi-DC table on the OAuth page lists /billing/ base URIs and omits .ae (FP; not re-read). Introduction page table is correct (9 domains). [YAML: NOT COVERED; no per-DC server list, only https://www.zohoapis.com/books/v3]
- per_page default conflict: pagination page says 200, invoices.yml says default 10, max 200.
- Daily limit by plan; 100/min/org; concurrency 5 free, 10 paid (soft).
- Docs and live accounts list differ: accounts-server table (multi-dc.html) omits .ae and SG; serverinfo lists them.
- Webhooks, reports: undocumented in API reference (see 7, 11).
- Token endpoint wants POST with query params (FP). [YAML: NOT COVERED; token endpoint absent]

## 13. Official SDKs
- GitHub org zoho (api.github.com/orgs/zoho/repos, all pages scanned for books/openapi/accounting/invoice): no Books SDK. Repos found:
  - https://github.com/zoho/zohobooks-antigravity-plugin : plugin for Antigravity using Zoho Books MCP server; created 2026-10-23, last push 2026-10-23; license: none declared (API shows null). Not an SDK.
  - https://github.com/zoho/zcrm_zbooks_inventory_management : CRM/Books inventory sample, last push 2018-11-09. Not an SDK.
  - https://github.com/zoho/zohofinance-Bitly-Invoice-Link : sample, not examined.
  - https://github.com/zoho/openapi-snippet : generic OpenAPI snippet generator, last push 2023-04-09.
  - Zoho CRM SDKs (zohocrm-typescript-sdk etc.) exist but are CRM only.
- https://github.com/zoho/zohobooks-openapi: 404 (FP). Official OpenAPI: the zip in section 1. Official SDK for TypeScript/JavaScript for Books: NOT FOUND in official sources (zoho.com/books/api/v3 pages and github.com/zoho). [YAML: the zip itself is the official OpenAPI source; no SDK info]

## 14. Sources
- https://www.zoho.com/books/api/v3/introduction/
- https://www.zoho.com/books/api/v3/oauth/
- https://www.zoho.com/books/api/v3/pagination/
- https://www.zoho.com/books/api/v3/errors/
- https://www.zoho.com/books/api/v3/openapi-all.zip (invoices.yml, organizations.yml, contacts.yml, chart-of-accounts.yml, journals.yml, items.yml, bills.yml, integration.yml, custom-modules.yml and grep across all 47)
- https://www.zoho.com/accounts/protocol/oauth/multi-dc.html
- https://accounts.zoho.com/oauth/serverinfo
- https://www.zoho.com/us/books/help/settings/automation/workflow-actions/webhooks.html
- https://api.github.com/orgs/zoho/repos (pages 1-8), https://github.com/zoho/zohobooks-antigravity-plugin (README, references/mcp-tools.md), https://api.github.com/repos/zoho/openapi-snippet
- Not read (search-result titles only, not used as facts): https://www.zoho.com/in/books/help/e-invoicing/einvoicing-sandbox.html
- Items marked FP came from an earlier first pass that is not kept; treat them as lower confidence.
