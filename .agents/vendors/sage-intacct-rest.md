# Sage Intacct REST API facts

URL aliases used below (full URLs also in section 14):
- G = https://developer.sage.com/intacct/docs/1/sage-intacct-rest-api
- R = https://developer.sage.com/intacct/apis/intacct/1/intacct-openapi/groups
- All pages were read as Markdown from the vendor site (page URL + ".md"). Object schemas were read from the OpenAPI JSON embedded in each R page (the "get" page of each object).
- The XML API is in sage-intacct.md (XML API notes, same folder) and is not repeated here. Differences are in section 12.

## Still not stated in official sources (docs read)
1. Sender ID / web services license price: NOT STATED IN DOCS. Only "Customers can contact their account manager" (G/rest-api-faq). Checked: rest-api-faq, get-started/quick-start, get-started/organizations-faq, get-started.
2. Sandbox base URL: NOT STATED IN DOCS. Same host api.intacct.com appears everywhere; non-production is a "Client Scope" choice on the application (G/get-started/quick-start). Some report examples use api-dev.intacct.com with no explanation (G/api-essentials/reports). Checked: oauth2, quick-start, headers, versioning, reports.
3. Refresh token lifetime and whether the old refresh token stops working after a refresh (rotation): NOT STATED IN DOCS. The refresh response returns a new refresh_token field, nothing more. Checked: oauth2, security, quick-start, JS/PHP tutorials.
4. OAuth scopes for accounting read vs write: NOT STATED IN DOCS. Only `offline_access` (to get a refresh token) is named. Access follows the user's Sage Intacct roles/permissions (G/authorization-and-security/security).
5. Numeric rate limits: only concurrency by tier and monthly API transaction entitlement are stated. Per-minute and per-hour request numbers are NOT STATED IN DOCS (headers X-IA-Minute-Rate-Limit and X-IA-Hour-Rate-Limit exist, sample values are "13"). Checked: headers, txn-volume-concurrency-scaling, error-handling, rest-api-faq.
6. Optimistic concurrency (ETag, version, If-Match, SyncToken): NOT STATED IN DOCS. No such header or field in headers.md, bulk-requests.md, owned-objects.md, or in the object schemas read. Only Idempotency-Key exists (section 9).
7. Documented "modified since" filter or change-data-capture endpoint: NOT STATED IN DOCS. Objects carry audit.modifiedDateTime and the query service filters on object fields, but no page says audit.modifiedDateTime is filterable. Checked: query-service, rest-api-faq, post-services-query reference.
8. How deleted records are reported to a poller: NOT STATED IN DOCS. Audit history objects exist (company-config/audit-history) but no page ties them to delete detection. Webhooks (Platform triggers) are the only push path.
9. Time zone rules for date-time fields: NOT STATED IN DOCS beyond examples ending in "Z" (e.g. 2025-05-05T18:19:06Z). Company timeZone is a company-preference setting.
10. REST objects for P&L, balance sheet, aged AR, aged AP, cash flow: NOT FOUND in llms.txt (no such report paths). GL reports found: trial balance, account balance, account balance by dimension, GL details, account group hierarchy. Cash management: bank register, check register.
11. Company-info "country": exact field is company-preference.operatingCountry (enum of country names). Fiscal year start is firstFiscalMonth (month name enum). No single "company info" object with all four fields on one page; see 10a.
12. Webhook payload for non-REST-object events and the full list of event names: NOT STATED IN DOCS (only after_create / after_update seen in a sample, and a "pull" eventType in the queue example).
13. Root page https://developer.sage.com/intacct/ : curl returned a Cloudflare "Sorry, you have been blocked" page, no FAQ read from it. The cost/non-customer FAQ text was found in G/rest-api-faq instead (section 2).
14. Credit-note enumerated list and account-type list (Asset, Liability, ...): GL account accountType in REST is only balanceSheet or incomeStatement; no finer type enum on the account page.

## 1. Product and API identity
- Product: Sage Intacct. REST API, current version path v1 ("API version 1"). Docs title "Sage Intacct REST API". (G/get-started)
- Base URL (production, as used in every sample): https://api.intacct.com/ia/api/v1 (R servers entry: "https://api.intacct.com/ia/api/v1"). Example path: https://api.intacct.com/ia/api/v1/objects/general-ledger/account (G/api-essentials/versioning).
- Sandbox base URL: see Still-not-stated item 2.
- Style: REST over HTTPS, JSON (Content-Type and Accept default application/json), standard verbs (G/get-started, G/api-essentials/headers). OpenAPI 3.0.3 in each reference page.
- URL families: /objects/{application}/{object}[/{key}], /services/core/query, /services/core/model, /services/bulk/job/create, /services/reports/..., /services/delivery/event/..., /workflows/{application}/{object}/{action}, /oauth2/{authorize|token|revoke|introspect}.
- Versioning: version is in the path. "New API versions will be released only with regular quarterly releases." Old versions supported two years after a new one. "As of 10 December 2025, API version 1-beta2 is deprecated." Deprecated field removed in the next version. (G/api-essentials/versioning)
- Response envelope: {"ia::result": ..., "ia::meta": {...}}. Create/update return {"ia::result": {"id","key","href"}}. 201 Created on POST, 204 on DELETE. (G/api-essentials/error-handling; R/accounts-receivable/groups/invoices/tags/accounts_receivable_invoices/paths/create-accounts-receivable-invoice)
- Release cadence: 2025 R4, 2026 R1..R4 quarterly. 2026 R1: "requests made with an invalid authentication token will return a 401 Unauthorized error" (was 400). (G/release-notes/2026-r1)
- Related products named in docs: Data Cloud (Snowflake access, 2026 R1), AI Gateway / MCP (2026 R2), Try it. (G/release-notes/2026-r1, 2026-r2, G/get-started)
- XML API remains: "Intacct continues to support the XML API, but new objects and features are released using the REST API." (G/get-started/xml-rest-object-map)

## 2. Developer access
- Requirement: "To access the Sage Intacct REST API, you must have a web services developer license. Customers can contact their account manager for more information." (G/rest-api-faq, question "Is there any cost associated with using the REST API?")
- Quick start: "you must have a Sage Intacct web services license. This license consists of a sender ID and sender password and is available exclusively to Sage Intacct customers and partners." (G/get-started/quick-start)
- Cost number: NOT STATED IN DOCS (item 1).
- Non-customers: "Access to the Sage Intacct APIs requires a Sage Intacct web wervices license. If you are not currently a Sage Intacct customer, visit the Sage Intacct pricing page ... and contact Sales" and "A Sage representative can help you determine the appropriate licensing and onboarding options." (G/rest-api-faq)
- So the sender ID is still required for REST: the application registration step says "For the Intacct Web Services License Key, use your Sage Intacct Sender ID" and asks for the sender password (G/get-started/quick-start).
- Registration steps (G/get-started/quick-start): Sage Developer Console (https://developer.sage.com/console/organisations) > Applications > New Application > API "Sage Intacct" > "Sage Intacct Developer Programme" > Enrol (with sender ID) > New Application > name (alphanumeric and .()@!?&_-), redirect URIs (https or mobile schemes only; also webhook/async URIs), allowed origin domains, sender ID, sender password, Client Scope. Credentials arrive after "await confirmation" by email.
- Client Scope: Production ("A web services ID might be associated with up to five production API keys") or Non-production ("sandbox or other test environments"; option "Enable Try it"). "You cannot change the client scope after it's created."
- Limits (G/get-started/organizations-faq): organizations per user 10, users per organization 10, applications per organization 10, credentials per organization 20. One sender ID per organization. Metrics refresh every 24-36 hours, history 12 months.
- Free sandbox account: NOT STATED IN DOCS as a free offer. Sandboxes exist as a REST object (company-config/sandbox, with a refresh operation, 2026 R3 release notes). (G/get-started/xml-rest-object-map; G/release-notes/2026-r3)
- Partner approval/certification before other companies' customers use it: NOT STATED IN DOCS. Docs say "Marketplace Partners, ISV solutions" transactions "do not count against the Performance Tier transaction entitlement purchased by a customer" (G/api-essentials/txn-volume-concurrency-scaling). Production use is allowed: "Yes, you can use the REST API in a production environment" with Client Scope Production (G/rest-api-faq).
- The company must authorize the sender ID: "either add your web sender ID to the Company Security tab or log in as an admin user when approving the OAuth authorization request." (G/authorization-and-security/oauth2)
- Fees: API transactions beyond the customer's tier are billed as overage: "Companies that exceed their monthly Performance Tier API transaction entitlement are charged an overage fee ... Sage Intacct does not block API transactions that exceed the API transaction entitlement." (G/api-essentials/txn-volume-concurrency-scaling)

## 3. Authentication
- OAuth 2.0 with JWT access tokens. Grants: authorization code, authorization code with PKCE (S256), client credentials. (G/authorization-and-security/oauth2)
- Authorize URL: GET https://api.intacct.com/ia/api/v1/oauth2/authorize ; params response_type=code, client_id, redirect_uri, state, scope (use `offline_access` to receive a refresh token); PKCE adds code_challenge and code_challenge_method=S256.
- Token URL: POST https://api.intacct.com/ia/api/v1/oauth2/token (form-urlencoded; client credentials sample uses JSON body).
  - authorization_code: grant_type, code, redirect_uri, client_id, client_secret (PKCE: code_verifier, no secret).
  - refresh_token: grant_type, refresh_token, client_id, client_secret, optional entity_id (text table) or location_id (text sample) for a sub-entity token. "Default is a top-level access token."
  - client_credentials: grant_type, client_id, client_secret, and either username (`userId@companyId` or `userId@companyId|entityId`) or session_id (a valid UI or API session id). Response has no refresh token: {"token_type":"Bearer","expires_in":43200}.
- Setup for client credentials: create a Web Services user (Company > Admin > Web Services Users) and add the client ID plus that user ID under Company > Setup > Company > Security > Authorized Client Applications (user ID case-sensitive).
- Access token lifetime: response samples show "expires_in": 43200 (12 h) for auth code, refresh and client credentials; the PKCE sample shows "expires_in": 28800 (8 h). No page states a fixed rule. Introspection sample: exp - iat = 10800 (3 h) in the sample numbers. Treat expires_in in the response as authoritative.
- Refresh token lifetime and rotation: NOT STATED IN DOCS (item 3).
- Tokens are JWTs holding "the ID of the currently logged-in user, the company ID, and other required information". Send as `Authorization: Bearer <token>` (header must start with Bearer, else GW-0034).
- Revoke: POST https://api.intacct.com/ia/api/v1/oauth2/revoke with token (access or refresh) plus client_id/client_secret in the body or HTTP Basic. Response {"revoked": true}. "You may request multiple tokens for a web services user/company ... when one of these tokens is revoked, the other tokens for that user/company are revoked too."
- Introspect (RFC 7662): POST https://api.intacct.com/ia/api/v1/oauth2/introspect. Bearer mode returns active, token_type, client_id, user_id, cny_id, iss, exp, iat. Basic mode adds company, company_key, entity_id, entity_key, user_key, session_id, ai_enabled. Refresh tokens return {"active": false}. Inactive when signature invalid, expired, issuer mismatch, session gone, token is a refresh token, or bearer/body mismatch. 503 on infrastructure failure.
- Permissions: the app "inherit[s] the same permissions as that user" (G/authorization-and-security/security). HTTPS required everywhere, including redirect URIs. Use `state` against CSRF. Secret key may be regenerated in the app registry.
- Scopes for accounting read/write: NOT STATED IN DOCS (item 4).

## 4. Tenancy
- A token is bound to one company (tenant) and one user, plus optionally one entity. Company ID is inside the JWT (cny_id) (G/authorization-and-security/oauth2). For client credentials the company is named in username `userId@companyId`. For auth code the user logs in to a company in the Sage Intacct login screen.
- Identifier name: company ID (cny_id; company_key in introspection). Obtained from the token (introspect) or known from the login. The OAuth callback itself returns only code and state.
- One token, several companies: NOT STATED IN DOCS as possible. Docs say multiple tokens may exist per web services user/company; one token = one company. A sender ID can be authorized by many companies (G/authorization-and-security/oauth2: company must authorize the sender ID).
- Multi-entity: "Multi-entity companies have a top-level parent entity with one or more sub-entities underneath. These sub-entities may own their records." Two ways to target an entity (G/authorization-and-security/oauth2, "Entity-level access"):
  1. Header `X-IA-API-Param-Entity: <entity id>` on any request using a top-level token. "If not provided, the default entity for the access token is used." (G/api-essentials/headers). The id is `company-config/entity.id`, e.g. `CentralUS-35`.
  2. A sub-entity access token: refresh request with entity_id (or location_id in the sample), or client credentials with username `user@company|entity`.
- Entity object: company-config/entity (XML LOCATIONENTITY). Key fields in section 10a. Entity list is at R/company-configuration/groups/entities.
- Entity-owned records carry `entity` (entity-ref) on most objects; filter or create within an entity by header. Shared/top-level object rules: NOT STATED on pages read beyond "These sub-entities may own their records".
- Companies below a console ("slide-in") in REST: NOT STATED IN DOCS (XML has clientid/locationid login; see sage-intacct.md).
- Developer organization/application binding (not tenancy): API usage metrics filter by Application ID, Company, Company Type (G/get-started/metrics).

## 5. Rate limits and concurrency
- Model: "performance tiers" define API transactions per month, concurrent API requests as application/company, and offline process concurrency (G/api-essentials/txn-volume-concurrency-scaling):
  | Tier | API transactions (monthly) | Concurrency app/company | Offline processes |
  | Tier 1 | 100,000 | 6/8 | 1 |
  | Tier 2 | 250,000 | 8/10 | 2 |
  | Tier 2-500k | 500,000 | 8/10 | 2 |
  | Tier 3 | 1,000,000 | 12/15 | 3 |
  | Tier 4 | 2,500,000 | 15/20 | 4 |
  | Tier 5 (Custom) | >2,500,000 | Custom | Custom |
- Meaning of 6/8: "any single application can use up to 6 API processes at a single point in time, while the company can use up to 8 concurrent API processes in total." "multiple integrations may safely operate within concurrency limits if the integrations issue small requests that do not overlap for more than two seconds."
- Transaction entitlement counts only the company's own integrations; Marketplace Partner, ISV and Sage apps do not count. Over the entitlement: overage fee, no blocking. (same page)
- Transaction counting: a request is "A group of transactions within one payload"; each record in create/update/delete is a transaction; "each query counts as one transaction" (G/get-started/metrics). Metrics are not for billing: "Do not use API metrics to determine billable API totals"; up to 3 days lag.
- Error codes: 429 Too Many Requests ("Bulk size exceeds rate limit or total number of requests sent in a period exceeds given quota") and 503 (overload). Gateway code GW-0010 "API rate limit exceeded: Throttle/rate-limit exceeded, no remaining slots". (G/api-essentials/error-handling, G/api-essentials/headers)
- Response headers (G/api-essentials/headers): X-IA-CPU-Request-Cost, X-IA-CPU-Limit, X-IA-CPU-Limit-Remaining, X-IA-CPU-Limit-Reset (seconds); X-IA-Throttle-Limit, -Remaining, -Retry-After (seconds) for concurrent requests; X-IA-Minute-Rate-Limit(+Remaining) "soft limit ... per 60 seconds"; X-IA-Hour-Rate-Limit(+Remaining, Retry-After) "hard limit ... per 60 minutes"; X-IA-TENANT-Throttle-Limit(+Remaining, Retry-After). "When a soft limit is reached, the request is permitted ... When a hard limit is reached, the request is rejected." Values on the page are samples only.
- Size limits (G/rest-api-faq): POST/PATCH body max 1MB; batch max 500 operations; query service max 4000 records; composite 2 to 10 sub-requests (G/api-essentials/bulk-requests); bulk file upload "no limit on the number of operations".
- Org limits in section 2.
- Async: Prefer: respond-async (parallel up to tenant concurrency) or respond-async-serialized (one at a time per tenant). (G/api-essentials/async-requests)

## 6. Pagination, filtering, incremental sync
- All filtering and paging goes through POST https://api.intacct.com/ia/api/v1/services/core/query (G/api-essentials/query-service; R/common-resources/tags/common_resources_query/paths/post-services-query). The plain GET list of an object "returns a collection with a key, ID, and link for each [record]. This operation is mostly for use in testing; use the query service".
- Request body: object (e.g. "accounts-receivable/invoice"), fields (required, explicit; "*" is not supported), filters, filterExpression, filterParameters, orderBy, start, size. Related fields by dot path (vendor.id). Child lines cannot be returned by querying the parent; query the line object (e.g. journal-entry-line) and pull parent fields. Array of query objects allowed (multi-query in one call).
- Paging: `size` max 4000 ("4000 maximum"); `start` first record (docs example "typically 1"). Response ia::meta: {totalCount, start, pageSize, next, previous}; sample default pageSize 100. "If next is greater than 0, update the start value ... Continue until next is null." Paging is not snapshot-stable: "page boundaries can shift and some records may be skipped or returned more than once."
- Filter operators: $eq $ne $lt $lte $gt $gte $in $notIn $between $notBetween $contains $notContains $startsWith $notStartsWith $endsWith $notEndsWith; null as a value tests empty. filterExpression uses 1-based indexes with and/or and parentheses. Aggregates: sum, avg, min, max, count (combinable).
- Date filters: ISO dates; $between for ranges; relative values today, yesterday, currentWeek, lastWeek, currentMonth, priorMonth, currentQuarter, priorQuarter, currentYear, priorYear, evaluated against filterParameters.asOfDate. Other filterParameters: caseSensitiveComparison, includePrivate.
- href cannot be used in filter/orderBy. Fields not queryable: writeOnly, list-valued, deprecated.
- Field discovery: model service GET/POST /services/core/model ("queryable fields, their data types, valid values, and relationships"); allowed operations service; saved queries as user views (G/rest-api-faq).
- Modified-since: records expose audit {createdDateTime, modifiedDateTime, createdBy, modifiedBy, createdByUser, modifiedByUser}. Whether to filter on audit.modifiedDateTime: NOT STATED IN DOCS (item 7). No sync token or CDC endpoint documented.
- Deleted records: NOT STATED IN DOCS (item 8). DELETE returns 204 "indicating that the record no longer exists".
- Push alternative: Platform trigger webhooks and a pull event queue (section 7).
- Batch GET of several keys: GET /objects/{app}/{object}/{key1,key2,...} up to 500 (G/api-essentials/bulk-requests).

## 7. Webhooks / events
- Mechanism: Platform Triggers (configured in the Sage Intacct UI) of type "HTTP post" with "Use webhook delivery" and a Client ID; or trigger type "Event queue" with pull endpoints. (G/webhooks-and-triggers/webhooks, G/webhooks-and-triggers/events)
- Objects: any REST object a trigger can be built on (sample: company-config/class with events after_create/after_update; payload sample is an employee expense). Full object/event list: NOT STATED IN DOCS (item 12).
- Delivery: POST over HTTPS to a public endpoint registered as an allowed URI in the app; "up to four total attempts"; 2xx = success; retry on 408, 429, 500, 502, 503, 504 after 10 s, 30 s, 90 s. Concurrent requests possible.
- Payload: the object's REST JSON body (sample shows nested key references, e.g. "employee": {"key": "973"}) = thin-to-medium, determined by the API object. Headers: X-ClientContext (base64 JSON: COMPANY, ENTITY, USER, OBJECTNAME, RESTOBJECTNAME, DOCTYPE, ID, VID, EVENT, EVENTNAME, TIMESTAMP in decoded sample), X-IA-Sage-Signature (base64 context incl. client ID and the JWT), Idempotency-Key.
- Signature verification (G/webhooks-and-triggers/webhooks): decode the JWT in X-IA-Sage-Signature, verify HS256 with your client secret, check exp (iat + 1 hour) and iss == "Sage Intacct"; compute SHA-256 hex of the raw body and compare to the JWT claim payload_signature (payload_signature_alg SHA-256). Other claims: iat (epoch ms), tenant_id, app_id.
- Idempotency: store each Idempotency-Key at least 24 hours and skip duplicates.
- Missed messages (pull queue): GET /ia/api/v1/services/delivery/event/count, GET .../event/list (returns events[] each with clientContext, contentType, eventId, eventType "pull", payload (base64), plus ackId), POST .../event/ack. "Up to 3 retries ... These messages are stored for up to 7 days."
- Async API results are also delivered by webhook: header X-IA-Webhook-EndpointURL (G/api-essentials/async-requests). Job status GET /services/core/async/job-status?jobId=... states: queued, inTransit, delivered, dead, cancelled, deferred; delivery detail kept 4 days; ACK is 202 with jobId and Retry-After.

## 8. Errors
- Shape (G/api-essentials/error-handling): {"ia::error": {"code","message","supportId","details":[{"code","message"}]}, "ia::meta": {"totalCount","totalSuccess","totalError"}}. Gateway errors: code "GW-00xx", details {"requestId"}.
- HTTP codes: 200, 201 (href in body), 202, 204 (every successful DELETE), 207 Multi-Status (bulk), 400, 401, 403, 404, 405, 409 ("Two requests from the same user have the same idempotency key or unique key"), 422 (business validation, e.g. code operationFailed with details code BL01001973), 429, 500 (give supportId/requestId to Support).
- Error codes seen: invalidKey, invalidRequest, operationFailed. Gateway 4xx GW-0010 to GW-0042 (0010 rate limit, 0011 invalid request/tenant/sender/client, 0012 missing tenant, 0014 invalid content type (XML sent), 0015 missing attribute, 0031 invalid token, 0032 invalid token payload, 0033 invalid endpoint, 0034 invalid authorization header, 0035 to 0039 token request body problems, 0042 forbidden). 5xx: GW-0001 "Unable to process request".
- Batch: non-atomic by default, each item has ia::status and ia::error; atomic with header X-IA-API-Param-Transaction: true; "207 Multi-Status, 404, 422 or another HTTP error". Composite stops on first failure with no rollback of earlier sub-requests.
- 2026 R1: invalid token now 401 (was 400).

## 9. Data conventions
- Money: strings with two decimals ("decimal-precision-2"), e.g. "totalPaid": "100.00"; request amounts accept numbers or strings (bill example txnAmount 100 and "555.00"). Fields: txnAmount (transaction currency), baseAmount (company base currency, read-only). Exchange rate fields are nested objects. (R object schemas)
- Currency: transaction currency vs base currency per record: currency {baseCurrency, txnCurrency, exchangeRate{...}} on invoices; bills use a `currency` object; entity has baseCurrency; company-preference.accounting.baseCurrency (read-only, default USD). Currency list object: company-config/txn-currency. Exchange rates: company-config/exchange-rate with exchange-rate-type.
- Dates: "string/date" = YYYY-MM-DD (e.g. 2024-05-05). Date-times: ISO 8601 UTC with Z (2025-05-05T18:19:06Z). Company dateFormat/timeZone settings are display settings in company-preference.dateTimeSettings.
- Ids: every object has `key` (system-assigned, string) and `id` (string). For many transactions "This value is the same as the `key` for this object" (invoice, bill, journal entry). For master data id is user-visible and unique (vendor id required unless document sequencing; GL account id length set per company). Path parameter {key} uses key. References are objects {key,id,href} and can be sent by id or key (e.g. "vendor": {"id": "1099 Int"}, "bill": {"key": "901"}).
- Owned objects: lines belong to a header (e.g. accounts-payable/bill-line owned by bill). Create with `lines` array; PATCH header with lines: with key = update line, without key = add line, "ia::operation": "delete" + key = remove line (all atomic). Owned lines also have their own endpoints (e.g. /objects/accounts-payable/bill-line/{key}); owner of a line cannot be changed. (G/api-essentials/owned-objects)
- Idempotency: header `Idempotency-Key` (UUID, max 256 chars) on POST and PATCH; result cached 48 hours, key stored 60 days; 409 on key reuse with different body; response header x-ia-idempotency-cached-date; not for model/query. (G/api-essentials/bulk-requests)
- Optimistic concurrency: NOT STATED IN DOCS (item 6). State changes are done by workflow actions, "The state can be modified through workflow operations like Submit and Reverse, but cannot be changed using the PATCH operation."
- Workflow (action) endpoints: POST /workflows/{application}/{object}/{action} e.g. /workflows/accounts-receivable/invoice/reverse (batch of keys, returns per-record state).
- Custom fields/objects: names carry prefix `nsp::` (e.g. nsp::travel_UDD). Custom fields on document types appear only on the derived object ("order-entry/document::Contract Invoice"). (G/api-essentials/query-service, G/custom-resources/user-defined-dimensions)
- Document conversion service exists (G/api-essentials/document-conversions), not read in detail.
- Enumerations are lowerCamelCase words (e.g. posted, partiallyPaid), unlike XML letter codes.

## 10. Objects
Common to all below: endpoints are under https://api.intacct.com/ia/api/v1. Standard operations on a master/transaction object: GET /objects/{path} (list: key,id,href only), POST /objects/{path} (create), GET /objects/{path}/{key}, PATCH /objects/{path}/{key}, DELETE /objects/{path}/{key}; rich reads through query service. Where an operation is missing it is listed. Each record has audit{createdDateTime, modifiedDateTime, createdBy..., modifiedBy...}, entity (entity-ref) and href. Source for operations: path listing in llms.txt (https://developer.sage.com/intacct/llms.txt); source for fields: the R page for the get operation of each object.

### a. Company / organisation info
- Entity: company-config/entity. Ops: list, create, get, update, delete (R/company-configuration/groups/entities/tags/company_configuration_entities). Fields: key, id (string), name, startDate, endDate, federalId, taxId, businessId, baseCurrency (object), firstFiscalMonth (enum None, january ... december), firstTaxMonth (same), weekStart (sunday...saturday), isRoot (read-only boolean), operatingCountry and defaultCountryForAddresses (enums of country names), openBooksStartDate, accountingType (None, entity, fund), manager, customer, vendor, taxSolution, enableInterEntityRelationships, interEntityPayableGLAccount, interEntityReceivableGLAccount, isReportingEntity, isLimitedEntity, enableEInvoicing (RO), branding, status (active|inactive).
- Company preferences: company-config/company-preference (singleton). Ops: get, update only (no key list). Fields: name, legalName, taxId, operatingCountry, legalAddress, companyAddress, companyStructure (flat|hierarchical), permissionType (userBased|roleBased), accounting {firstFiscalMonth, baseCurrency (RO, default USD), reportingMethod (None|accrualBasis|cashBasis, RO), accountingPeriods (standard|custom, RO), primaryAccountNumberLength, subAccountNumberLength, accountFieldSeparator, enableCustomCurrency, firstTaxMonth, weekBeginsOn}, dateTimeSettings {timeZone, dateFormat, timeFormat}, locale, workdays. (R/company-configuration/groups/preferences)
- Locations (also entities): company-config/location, locationType enum entity|elimination|location (RO), baseCurrency (RO), parent, manager, status.

### b. Chart of accounts: general-ledger/account
- Ops: list, create, get, update, delete. (R/general-ledger/groups/gl-accounts)
- Fields: key (RO), id (string), name, accountType enum balanceSheet | incomeStatement (default balanceSheet), normalBalance debit|credit, closingType nonClosingAccount|closingAccount|closedToAccount, closeToGLAccount, alternativeGLAccount none|payablesAccount|receivablesAccount, disallowDirectPosting, enableGLMatching, reconciliationSequence, requireDimensions, category, isTaxable, taxCode, mrcCode, constructionCategory (None, cost, revenue, overbilling, underbilling, offset, ...), status active|inactive, entity.
- Parent/sub accounts: no parent field on the account schema. Hierarchy lives in account groups (general-ledger/account-group, account-group-hierarchy, account-group-member). Finer account types (asset, liability, ...): NOT STATED (item 14).

### c. Customers and vendors: two objects
- Customer: accounts-receivable/customer. Ops: list, create, get, update, delete. Fields: key, id (user-visible), name, status (active|activeNonPosting|inactive), customerType, parent, term, currency (string), creditLimit (number), isOnHold, taxId, discountPercent (string), deliveryOptions (print|email|both), customerRestriction (unrestricted|rootOnly|restricted), restrictedLocations/Departments, contactList[] (customer-contact), contacts (primary, billTo, shipTo), defaultRevenueGLAccount, totalDue (RO dec2), lastInvoiceCreatedDate (RO), isOneTimeUse, enableOnlineACHPayment, enableOnlineCardPayment, notes. (R/accounts-receivable/groups/customers)
- Vendor: accounts-payable/vendor. Ops: list, create, get, update, delete, plus workflows approve, decline. Fields: key, id (required unless document sequencing), name, status (active|activeNonPosting|inactive), state (s, a, r), vendorType, parent, term, currency, taxId, creditLimit, isOnHold, doNotPay, preferredPaymentMethod (printedCheck, chargeCard, EFT, cash, ACH, ...), paymentPriority (None, urgent, high, normal, low), billingType (None, openItem, balanceForward), filePaymentService (ach, bankFile, none), form1099, contactList[], vendorBankFileSetup[], totalDue (RO), lastBillCreatedDate, lastPaymentMadeDate, defaultExpenseGLAccount. (R/accounts-payable/groups/vendors)
- A vendor can link to a customer and an employee (RO refs). Contacts: company-config/contact.

### d. Items: inventory-control/item
- Ops: list, create, get, update, delete. Fields: key, id, name, status, itemType (inventory, nonInventory, purchaseOnlyNonInventory, salesOnlyNonInventory, kit, stockableKit), costMethod (standard, average, FIFO, LIFO), productLine, unitOfMeasureGroup, purchasing{}, sales{}, itemTaxMap[], warehouseInfo[], itemVendor[], kitComponents[], quantityOnHand etc. (RO strings), isEnabledForContracts. (R/inventory-control/groups/items)
- Module requirement (Inventory Control subscription) for this endpoint: NOT STATED on the page read.

### e. Tax rates / codes
- Tax detail: tax/tax-detail. Ops: list, get only (R/tax/tags/tax_tax-details). Fields: id, status, taxUniqueId, taxRate enum (None, standard, reduced, exempt, zero, federal, provincial, reverseChargeVAT, intraCommunityDeliveryExemption, exportOutsideEUExemption, outsideVATScope), taxType (sale|purchase), amountToTax (None, fullAmount, amountWithinRange), description, taxPercent (string, 8 decimal places), taxLimit, reverseCharge, taxAuthority, glAccount, taxSolution.
- Tax solution: tax/tax-solution. Ops: list, get, delete. Fields: id, description, status (active|inactive|notConfigured), taxSolutionType (custom|standard), taxCalculationMethod (noTax, simpleTax, advancedTax, avaTax, VAT), enableMultilineTax, taxSubmissionStartDate, taxSubmissionDateBasis, salesGLAccount, purchaseGLAccount.
- Other tax objects: tax-authority, tax-record, tax-return, order-entry-tax-detail/schedule, purchasing-tax-detail/schedule, contact-tax-group, item-tax-group, account-label-tax-group. Invoices/bills/adjustments reference `taxSolution` and have per-line `taxEntries[]` (invoice-tax-entry, bill-tax-entry, ...).

### f. Sales invoices: accounts-receivable/invoice (lines: invoice-line, tax: invoice-tax-entry)
- Ops: list, create, get, update, delete; workflows submit, reclassify, reverse (/workflows/accounts-receivable/invoice/reverse), generate-pdf. (R/accounts-receivable/groups/invoices)
- Header fields: key=id (same value), invoiceNumber, state, referenceNumber, description, invoiceDate, dueDate (create requires invoiceDate and dueDate per request schema), discountCutOffDate, dueInDays (RO), customer, term, currency {baseCurrency, txnCurrency, exchangeRate}, totalBaseAmount, totalBaseAmountDue, totalTxnAmount, totalTxnAmountDue (RO dec2), moduleKey (accountsReceivable|orderEntry), salesDocument, taxSolution, invoiceType (None, invoice, eInvoice, eReporting), invoiceMode (None, tlb1, tps1, b1, s1; France), eInvoiceStatus (submitted, issuedByPlatform, ... completed), attachment, dunningCount, customerMessage, recurringSchedule, paymentInformation, invoiceSummary, downloadURL, lines[].
- state enum: reversed, reversal, draft, submitted, partiallyApproved, declined, noValue, posted (default), paid, partiallyPaid, selected. Lifecycle: draft, posted on submit, partiallyPaid/paid as payments apply, reversed. Deprecated: `action` (use state), `documentId` (use salesDocument).
- Line fields: key, id, glAccount, accountLabel, txnAmount (dec2), baseAmount (RO), memo, lineNumber (RO), isSubtotal (None|subtotal|tax RO), overrideOffsetGLAccount, allocation, dimensions, taxEntries[], paymentInformation.

### g. Credit notes / credit memos: accounts-receivable/adjustment
- Object description: "An AR adjustment represents a credit or debit transaction that modifies the amount owed by a customer." Ops: list, create, get, update, delete; workflows submit, reclassify, reverse. (R/accounts-receivable/groups/adjustments)
- Fields: key, id, adjustmentNumber, documentNumber (invoice number referenced), txnType (record type `ra`), state (same enum as invoice, default posted), description, createdDate, glPostingDate, customer, baseCurrency, txnCurrency, exchangeRate, taxSolution, invoiceType, eInvoiceStatus, adjustmentSummary, lines[] (adjustment-line: glAccount, accountLabel, memo, adjustmentType, isTax, taxEntries[], dimensions, txnCurrency, baseCurrency).
- Credit vs debit is not a separate field name on the page; sign convention: NOT STATED on pages read.
- Applying a credit to an invoice is done through AR payment details (arAdjustment / positiveAdjustment references), see i.

### h. Bills and vendor credits
- Bill: accounts-payable/bill (lines: bill-line, tax: bill-tax-entry). Ops: list, create, get, update, delete; workflows submit, approve, decline, recall, reverse. (R/accounts-payable/groups/bills)
- Bill fields: key=id, billNumber, state, vendor, term, referenceNumber, description, postingDate, dueDate, createdDate, discountCutOffDate, recommendedPaymentDate, isOnHold, isTaxInclusive, paymentPriority (urgent, high, normal, low), totalBaseAmount, totalBaseAmountDue, totalTxnAmount, totalTxnAmountDue (RO dec2), currency, taxSolution, moduleName (accountsPayable, purchaseOrder, employeeExpense RO), sourceModule, documentSource, importStatus, attachment, location, retainage, lines[].
- Bill state enum: reversed, reversal, analyzing, partiallyApproved, submitted, declined, noValue, posted, paid, partiallyPaid, selected, draft (default draft).
- Bill-line: glAccount, accountLabel, txnAmount, totalTxnAmount, baseAmount (RO), memo, dimensions{location, department, employee, project, customer, vendor, item, warehouse, class, task, costType, asset, contract, affiliateEntity, loanAccount, workOrder, propertyLease}, taxEntries[], form1099, fixedAsset, amortization fields, project.
- Vendor credit: accounts-payable/adjustment (vendor "debit or credit memo transactions"). Ops: list, create, get, update, delete; workflows submit, reverse. Fields: key, id, adjustmentNumber (unique unless sequencing), state (reversed, reversal, draft, noValue, posted, paid, partiallyPaid, selected; default draft), action (draft|submit), vendor, description, createdDate, referenceNumber, isTaxInclusive, totals (totalEntered, totalBaseAmountDue, txnTotalEntered, txnTotalDue RO), currency, lines[]. Debit vs credit: payment details reference apDebitAdjustment and apCreditAdjustment separately. (R/accounts-payable/groups/adjustments)

### i. Payments received and made
- Received: accounts-receivable/payment (lines payment-line, details payment-detail). Ops: list, create, get, delete; workflows submit, reverse. No update. (R/accounts-receivable/groups/payments)
  - Fields: key, id, payerName, customer, financialEntity (bank/account), paymentMethod (None, printedCheck, creditCard, eft, cash, onlineChargeCard, onlineAchDebit, paymentAcceptanceService), documentNumber, referenceNumber, description, paidDate, baseCurrency, txnCurrency, exchangeRate, state (complete default, reconciled, draft, reversed, reversal), bankReconciliationStatus (cleared, uncleared, matched; RO), bankReconciliationDate, undepositedGLAccount, overPaymentAmount, paymentDetails[], lines[].
  - Link to invoices: each payment-detail has arInvoice / arInvoiceLine, arAdjustment / arAdjustmentLine, positiveAdjustment, negativeInvoice, arAdvance, inlineTxn, postedOverPayment references plus discountDate.
- Made: accounts-payable/payment (lines payment-line, details payment-detail). Ops: list, create, get, update, delete; workflows submit, approve, decline, confirm, print, reverse. (R/accounts-payable/groups/payments)
  - Fields: key, id, vendor, financialEntity, paymentMethod (string), paymentDate, documentNumber, description, baseCurrency, txnCurrency, exchangeRate, state (partiallyApproved, submitted, voided, confirmed, approved, draft (default), declined, delivered, printVoided, quickDelivery), action (draft|submit), cleared (cleared, uncleared, matched RO), clearedDate, paymentRequestMethod, details[], lines[].
  - Link to bills: payment-detail has bill / billLine, apDebitAdjustment(+Line), apCreditAdjustment(+Line), apAdvance, inlineBill, plus state (confirmed|draft).

### j. Manual journal entries: general-ledger/journal-entry
- Ops: list, create, get, update, delete (R/general-ledger/groups/journal-entries). Lines: journal-entry-line, taxes: journal-entry-tax-entry.
- Header: key=id, txnNumber (integer RO), glJournal (journal ref), description, postingDate, automaticReversalDate, reversedFromDate, referenceNumber, baseLocation, balance (dec2), state (draft, submitted, partiallyApproved, approved, posted (default), declined, reversalPending, reversed), txnSource (None|bank RO), tax, lines[].
- Line: txnType (debit|credit), txnAmount (dec2, positive with txnType giving sign), entryDate, description, documentId, glAccount, dimensions, allocation, currency (RO), baseAmount (RO), accountingPeriod, isBillable.

### k. Bank accounts and bank transactions
- Bank account (read union): cash-management/bank-account, list and get only (R/cash-management/groups/accounts). Checking account: cash-management/checking-account, list, create, get, update, delete. Savings and credit-card accounts have separate objects (cash-management/savings-account, credit-card-account).
- Checking account fields: id, bankAccountDetails {accountNumber, bankName, accountHolderName, routingNumber, branchId, currency, bankAddress}, accounting {glAccount, apJournal, arJournal, serviceChargeGLAccount, interestGLAccount, ...}, reconciliation, checkPrinting, department, location, status, ach, bankFile, financialInstitution (RO), bankingCloudConnection.
- Bank transaction (bank feed data): cash-management/bank-transaction. Ops: list, get; workflows assign-customer, ignore, stop-ignoring. No create via this object. Fields: key, id, financialAccount, txnType (withdrawal, deposit, charge, payment), postingDate, documentType, documentNumber, amount (dec2), description, payee, txnId, bankReferenceNumber, reconciliationInformation {status: unmatched, cleared, matched, partiallyMatched, selectedToMatch, selectedToUnmatch, ignored, draftMatched; amountToMatch; matchingSequence}, bankFeed, customer. (R/cash-management/groups/bank-transactions)
- Other cash objects: deposits, bank-reconciliation, credit-card-txn, bank-txn-rule-set, undeposited-fund (G/get-started/xml-rest-object-map).

### l. Currencies and exchange rates
- Currencies: company-config/txn-currency. Ops: list, create, get, update, delete. Fields: id, currencyType (iso|custom), name, isoCode (RO), currencyFormat, unit, subUnit, symbol, thousandSeparator, decimalSeparator, alignment. (R/company-configuration/tags/company_configuration_transaction-currencies)
- Exchange rate: company-config/exchange-rate (header fromCurrency, toCurrency, exchangeRateType, lines[]); line: effectiveStartDate (date), rate (number), reciprocalRate (number). Ops: list, create, get, update, delete. Exchange rate type: company-config/exchange-rate-type (same ops). (R/company-configuration/groups/exchange-rates)

### m. Tracking dimensions
- List all dimensions in use, including user-defined: GET /services/company-config/dimensions/list ("list dimensions") (R/company-configuration/tags/company_configuration_dimensions): returns dimensionName, dimensionLabel, termName, isUserDefinedDimension, isEnabledInGL, dimensionEndpoint (e.g. /objects/company-config/department, /objects/platform-apps/nsp::travel_UDD).
- Location: company-config/location; Department: company-config/department; Class: company-config/class. All: list, create, get, update, delete. status enum active | activeNonPosting | inactive (dimension-status). Fields: key, id (string), name, parent, status; location adds taxId, businessId, startDate, endDate, locationType (entity|elimination|location), manager, baseCurrency; department adds number, reportTitle, supervisor; class adds description, locationKey.
- Project: projects/project. Ops: list, create, get, update, delete. Fields: id, name, description, projectCurrency, category (None, contract, capitalized, internalNonBillable, internalBillable), projectStatus, startDate, endDate, billingType (None, timeAndMaterial, fixedFee, fixedFeeAndExpenses), contractAmount, customer, manager, department, location, class, parent, paymentTerm, budget. Also tasks, cost types, project types. (R/project-and-resource-management/groups/project-management)
- Transaction lines carry `dimensions` {location, department, employee, project, customer, vendor, item, warehouse, class, task, costType, asset, contract, affiliateEntity, ...}. User-defined dimensions: object name `nsp::<integrationName>` under /objects/platform-apps/, e.g. platform-apps/nsp::travel_UDD; "The id value for a UDD record is always the same as the key value"; they appear inside the `dimensions` object on transactions but not in the downloadable schema; discover with model service. Names are case-sensitive as created. (G/custom-resources/user-defined-dimensions)

### n. Attachments
- Attachment: company-config/attachment (container; XML SUPPORTINGDOCUMENTS). Ops: list, create, get, update, delete. Fields: key, id, name, description, folder, files[] (company-config/file). GET returns "Base64-encoded versions of all files in the attachment". (R/company-configuration/groups/attachments)
- File: company-config/file. Ops: list, get, delete. Fields: key, id, name, size (RO), externalStorageId (RO), data (base64zip), parentId, attachment (RO). Folder: company-config/folder.
- Link to records: transactions carry `attachment` {key,id} (invoice, bill, vendor, customer, journal and others).

## 11. Reports
- Service (G/api-essentials/reports): POST /services/reports/{application}/{report} with {reportName (required), outputType html|pdf|csv|excel|text, outputLocation intacct|cloud, cloudStoreParameters, title1, title2, footerText, scheduledReportDate, parameters{}}. Response 202 Accepted with Location header, Retry-After 30 s, body {status "submitted", reportId, href}. No JSON/row output type: results are files in the listed formats.
- Status: GET /services/reports/status?reportId=&outputType=&outputLocation= ; completed with intacct storage returns 303 with downloadURL; cloud returns 200 with cloudStore target/path. Cancel: POST /services/reports/cancel only while status "submitted". Download: GET /services/reports/download?reportId=&outputType=. Stored report objects: reports/stored-report, stored-report-error-record, interactive-custom-report (CRUD). Parameters schema of any report: GET /services/core/model?name=services/reports/general-ledger/<report>.
- Trial balance: POST /services/reports/general-ledger/trial-balance. parameters: timePeriod {periodToDate | dateRange}, reportingBook (string; accounting method comes from the book), adjustmentBooks[], includeReportingBook, ownershipStructure, dimensions, dimensionTypes, dimensionGroups, subDimensions (include*), individualReport, excludeAdjustments, showYTDBalances, showZeroBalanceAccounts (all|onlyWithActivity|doNotShow), showStatisticalAccounts, showDebitCreditBalances, reportingAccountLabel. (R/general-ledger/groups/gl-reports/tags/general_ledger_trial-balance-reports)
- Account balance: POST /services/reports/general-ledger/account-balance (timePeriod, reportingBook, glAccountRange {startingAccount, endingAccount}, glAccountGroup, dimensions, txnPresentation summary|detail, showYTDBalances, showZeroBalanceAccounts). By dimension: .../account-balance-by-dimension. Account group hierarchy: .../account-group-hierarchy (financial statement style, reporting account labels).
- GL details (transaction detail / general ledger): POST /services/reports/general-ledger/details. parameters: timePeriod, reportingBook, txnStateSelection (postedTxnsOnly|unpostedTxnsOnly|postedAndUnpostedTxns), accountSelection (range|multiple|all), glAccountRange[], glAccountGroup, dimensions and groupings, groupBy (none, locationOnly, departmentOnly, locationAndDepartment, departmentAndLocation), showDetail, showNetChange, showTxnNumber, showYTDBalances, documentNumberType.
- Cash/accrual: via reportingBook (book id). Period comparison, budget: NOT STATED on these report pages; use account-balance reports.
- Bank register: .../cash-management bank-register report; check register report (R/cash-management/groups/cm-reports).
- Profit and loss, balance sheet, aged receivables, aged payables, cash flow: NOT FOUND (item 10). Interactive custom reports (create via reports/interactive-custom-report) are the generic path (2026 R1 release notes list it under Reports).
- Response row structure for report output: NOT STATED (files only).

## 12. Known gaps and quirks, REST versus XML
- Entity selection: XML uses locationid in login or companyid `console|client|entity`; REST uses X-IA-API-Param-Entity header or username `user@company|entity` or sub-entity token (G/authorization-and-security/oauth2, sage-intacct.md section 4).
- Sender ID: XML puts senderid/password in every request control block; REST binds sender ID and password once to the developer application and company must authorize the sender (quick-start, oauth2).
- Auth: XML sessions (getAPISession) vs REST OAuth 2.0 JWT, 12h/8h samples; REST client credentials can use a UI/API session_id.
- Ids: XML RECORDNO integer vs REST `key` string plus `id`. For AR invoice, bill, journal entry key equals id.
- Dates: XML mm/dd/yyyy vs REST YYYY-MM-DD; amounts: XML numbers (2 decimal rounding) vs REST decimal strings.
- Paging: XML pagesize 1-2000 default 100, offset, readMore vs REST size up to 4000, start, next/previous in ia::meta. XML query filter names (equalto, ...) vs REST $eq ... operators.
- Create/update: XML invoice create/update/reverse were legacy functions only; REST has full POST/PATCH on accounts-receivable/invoice plus workflow endpoints. XML "transactions" (all-or-nothing) = REST header X-IA-API-Param-Transaction: true on batch.
- States: XML bill STATE D/PA/S/U/A and journal I/S/X/A/P/R/L/Z vs REST words (draft, partiallyApproved, submitted, declined, posted, reversed, ...). A payment-state enum for AP payments is new in REST object form.
- Errors: XML error element vs REST ia::error with GW- gateway codes.
- Rate model: XML tenant concurrency queue (held about 5 s) vs REST performance tiers, 429/503, overage billing.
- Object coverage: XML-only objects exist; the object map (G/get-started/xml-rest-object-map) lists, per module, the XML object and the REST equivalent with "No equivalent" where there is none, and REST-only objects (e.g. accounts-receivable/invoice-tax-entry, accounts-payable/check-run).
- Docs warn: paging is not snapshot-stable; parent queries cannot return child lines; "*" is not supported in fields; custom fields of document types only via derived object; deprecated fields: invoice `action`, `documentId`, `createAPBill`; 2026 R4 and R3 deprecation tables (G/release-notes/2026-r4, 2026-r3).
- Read-only fields: totals on invoices and bills, state (change via workflows), bankReconciliation status, many `*Currency` objects.
- Beta versions: 1-beta2 deprecated 10 Dec 2025.
- Regional differences: France e-invoicing fields (invoiceType, invoiceMode b1/s1/tlb1/tps1, eInvoiceStatus), tax solutions (VAT/AU/GB/ZA inclusive tax flags isTaxInclusive), German tax fields. Edition differences beyond this: NOT STATED.
- Developer site moving: XML reference moves to developer.sage.com/intacct at the 2027 R1 release (G/release-notes/2026-r4).

## 13. Official SDKs
- No official REST SDK or OpenAPI download link found on the pages read. Official samples: PHP and Node.js OAuth tutorials (G/tutorials/your-first-api-requests/php-oauth2-example, js-oauth2-example), a Postman collection tutorial (working-with-postman-collections), an OAuth sample zip https://assets.devx.sage.com/assets/intacct/code-samples/oauth_samples.zip, and "Try it" in the reference pages (non-production client).
- XML-era SDKs (from sage-intacct.md): github.com/Intacct/intacct-sdk-js (Apache-2.0, Apr 23 2026). Vendor says no further enhancements for XML SDKs and recommends REST.
- MCP and AI Gateway: https://developer.sage.com/intacct/docs/ai/1/mcp-setup-and-connection-guide and sage-intacct-ai-gateway-guide (linked, not read).

## 14. Sources (all read as page URL + ".md" unless stated)
- https://developer.sage.com/intacct/llms.txt (saved as llms.txt)
- G/get-started ; G/get-started/quick-start ; G/get-started/organizations-faq ; G/get-started/xml-rest-object-map ; G/get-started/metrics (first 1500 bytes)
- G/authorization-and-security/oauth2 ; G/authorization-and-security/security
- G/api-essentials/headers ; query-service ; error-handling ; bulk-requests ; async-requests ; reports ; txn-volume-concurrency-scaling ; versioning ; owned-objects
- G/custom-resources/user-defined-dimensions
- G/webhooks-and-triggers/webhooks ; G/webhooks-and-triggers/events
- G/rest-api-faq
- G/release-notes/2026-r1 ; 2026-r2 ; 2026-r3 ; 2026-r4
- https://developer.sage.com/intacct/ (root): blocked by Cloudflare via curl; not read.
- R page for the get operation (schema) of: accounts-receivable invoices, customers, adjustments, payments; accounts-payable bills, vendors, adjustments, payments; general-ledger accounts, journal-entries; company-configuration entities, company-preferences, locations, departments, classes, attachments, files, exchange-rates, transaction-currencies; cash-management checking-accounts, bank-transactions; inventory-control items; tax tax-details, tax-solutions; projects; common-resources query (post-services-query); GL report paths trial-balance, account-balance, account-balance-by-dimension, details, account-group-hierarchy; cash-management bank-register. Each at https://developer.sage.com/intacct/apis/intacct/1/intacct-openapi/groups/<group>/tags/<tag>/paths/<operation>.md as listed in llms.txt.
