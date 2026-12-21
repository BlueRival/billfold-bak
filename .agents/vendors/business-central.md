# Microsoft Dynamics 365 Business Central API (fact sheet)

Collected 2026-12-21 from Microsoft Learn pages (URLs in section 14). Facts only. "BC" = Business Central.

## Still not stated in official sources

- Access token lifetime for BC tokens (NOT STATED IN DOCS (pages checked: automation-apis-using-s2s-authentication, devenv-develop-connect-apps, administration-center-api)).
- Trial tenant cost, length and exact limits as a developer trial (NOT STATED IN DOCS on the pages read; environment-types only mentions a "30 day trial" in the presales section).
- Expiry or auto-deletion rule for free sandbox environments (NOT STATED IN DOCS (pages checked: environment-types, tenant-admin-center-environments)).
- API fee or per-call charge; license needed for service-to-service use (NOT STATED IN DOCS beyond a pointer to the Dynamics 365 licensing guide (pages checked: automation-apis-using-s2s-authentication)).
- Allowed values of account.subCategory (NOT STATED IN DOCS (pages checked: resources/dynamics_account)).
- Retry-After or rate limit headers on 429 (NOT STATED IN DOCS (pages checked: dynamics-rate-limits, operational-limits-online, web-service-performance)).
- Server-driven paging details: page size default, odata.nextLink, odata.maxpagesize (NOT STATED IN DOCS on pages read; the page "server-driven-paging-in-odata-web-services" is linked but was not read).
- Delta links / change tracking / deleted-record feed for REST polling (NOT STATED IN DOCS (pages checked: dynamics-subscriptions, devenv-connect-apps-tips, odata-client-performance); dynamics-tracking-changes URL returned 404).
- Whether v2.0 API exposes bank transactions / bank statement lines (NOT STATED IN DOCS (pages checked: company resource navigation list, bankAccount)).
- ETag format and exact error for a stale If-Match in API v2.0 (partly: error code Request_EntityChanged "Another user has already changed the record." is listed; HTTP status for it NOT STATED on pages read; odata-optimistic-concurrency URL returned 404).
- Money precision, currency rounding rules beyond currency.amountRoundingPrecision (NOT STATED IN DOCS).
- Date/time zone rules (UTC) for datetime fields (NOT STATED IN DOCS on pages read; examples show "Z" suffix).
- Official SDK for the API (NOT STATED IN DOCS (pages checked: dynamics-open-api, devenv-develop-connect-apps)).
- Sales invoice "void" action (NOT STATED IN DOCS; actions listed are cancel, cancelAndSend, makeCorrectiveCreditMemo, post, postAndSend, send).
- Payments applying to credit memos, or partial application fields beyond appliesToInvoiceId (NOT STATED IN DOCS (pages checked: customerPayment, vendorPayment)).
- Fiscal year end / accounting period closing via API (NOT STATED IN DOCS beyond accountingPeriod fields).
- Per-country localization differences of the API (NOT STATED IN DOCS (pages checked: API v2.0 landing page, environments pages)).

## Where the facts come from

All facts come from learn.microsoft.com (Dynamics 365 Business Central dev-itpro documentation). No microsoft.com partner pages and no admin center pages were read.

## 1. Product and API identity

1. Product: Dynamics 365 Business Central. The standard API is called "API (v2.0)". It supports "Connect apps" using REST. Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/api-reference/v2.0/
2. APIs for BC online are enabled by default. For on-premises they must be enabled by an admin (ODataServicesEnabled, ApiServicesEnabled, default OData port 7048). Source: .../api-reference/v2.0/ and .../enabling-apis-for-dynamics-nav
3. Extending the standard APIs with extra fields is "currently not possible". A custom API must be written in AL instead. Source: .../api-reference/v2.0/
4. Base URL: `https://api.businesscentral.dynamics.com/v2.0`. The "v2.0" in it "stems from the time when Business Central started supporting multiple environments". Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/webservices/api-endpoint-structure
5. Environment part: `{Base URL}/{Entra ID}/{Environment name}` or `{Base URL}/{Environment name}`. Source: api-endpoint-structure
6. Standard API route: `{Base URL}/{Environment information}/api/v2.0`. Example: `https://api.businesscentral.dynamics.com/v2.0/production/api/v2.0`. Source: api-endpoint-structure and https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/api-reference/v2.0/endpoints-apis-for-dynamics
7. Direct tenant form: `https://api.businesscentral.dynamics.com/v2.0/<user domain name>/<environment name>/api/v2.0`, example with `<domain>/sandbox`. Source: endpoints-apis-for-dynamics
8. Microsoft Graph form: `https://graph.microsoft.com/beta/financials/`. Source: endpoints-apis-for-dynamics
9. Custom and other APIs: `{Base URL}/{Environment information}/api/{API publisher}/{API group}/{API version}`. Automation API: `.../api/microsoft/automation/v2.0/companies({companyId})/{endpoint}`. Source: api-endpoint-structure
10. On-premises form: `https://<base URL>:<port>/<serverInstance>/api/<API version>/`, example `https://<host>:7048/bc/api/v2.0`. Source: endpoints-apis-for-dynamics
11. Style: OData (REST). GET on the base URL returns the service document (list of APIs); `$metadata` returns field metadata. Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-develop-connect-apps and devenv-connect-apps-tips
12. Payloads shown in the docs are JSON. Source: all resource pages (JSON representation sections).
13. API update cycle is "Monthly" for online. Source: endpoints-apis-for-dynamics
14. v1.0 to v2.0 changes: GUID keys replace multipart keys; `SystemId` can be given on create; complex properties (for example `address`) replaced by first-level properties; option fields became enums; enum values are in `$metadata`, captions in `entityDefinitions`. Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/api-reference/v2.0/transition-to-api-v2.0
15. A downloadable OpenAPI file exists only for v1.0 ("no downloadable .yaml file for version 2.0"). Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/api-reference/v2.0/dynamics-open-api
16. Environments are created per country. "The specified country determines the localization for the environment and the Azure region". W1 (nonlocalized) is available by choosing a country that uses the W1 BaseApp. Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/administration/tenant-admin-center-environments
17. Some fields are region specific: vendor.irs1099Code is documented as "US only". Source: .../resources/dynamics_vendor
18. `Accept-Language` request header sets response language and regional formatting (dates). Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-connect-apps-tips
19. Microsoft APIs Terms of Use apply. Source: API v2.0 landing page.

## 2. Developer access

1. The doc says: to explore the REST APIs "you must first sign up for a trial tenant". Source: devenv-develop-connect-apps
2. Premium and Essential subscriptions give each customer one production and three sandbox environments at no extra charge. Extra production environments are bought through a CSP partner; each includes three extra sandboxes and 4 GB extra tenant-wide database capacity. Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/administration/environment-types
3. Sandbox: for testing, can be deleted at will; debugging endpoint open by default; outbound HTTP calls from extensions blocked by default. Source: environment-types
4. Sandbox environments can be created in any country where BC is available, on any available version, via the admin center (Environments > New) or the admin center API. A new environment is not usable until State is Active. Source: tenant-admin-center-environments
5. Partner Sandbox license: needs a valid MPN ID; at least five users per tenant; "Partners can purchase ... license ... that don't expire"; request via experience.dynamics.com; pay by credit card, invoice if over $500/month; first five licenses give one production and three sandbox environments; each license adds 5 GB on top of an 80 GB base. Not allowed for customer tenants or production. Source: environment-types
6. Presales: a "30 day trial" and the Business Central Premium Trial via CSP in Partner Center are mentioned; "wait 24 hours" after sign-up before performance tests. Source: environment-types
7. Entra app registration is needed for OAuth. Register in the Microsoft Entra admin center; supported account types single tenant or multitenant. Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/administration/automation-apis-using-s2s-authentication
8. If "Dynamics 365 Business Central" does not appear in the app permission list, the tenant must first have a BC free trial (a "free trial" sign-up link is given). Source: devenv-develop-connect-apps
9. Client secret durations offered in that page: 1 year, 2 years, "Never Expires". Production should use a certificate or federated credential instead of a secret (admin center API page). Source: devenv-develop-connect-apps; https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/administration/administration-center-api
10. Basic auth with web service access key: not supported in BC online since October 2022 (deprecated); on-premises only. Source: devenv-develop-connect-apps
11. API fees / licensing: S2S doc says "Refer to license guide for scenarios and usage". No per-call fee stated. Source: automation-apis-using-s2s-authentication

## 3. Authentication

1. Microsoft Entra ID is the authentication for the online endpoints. Source: endpoints-apis-for-dynamics
2. Client credentials ("service-to-service", S2S) flow is supported. Available online since BC version 18.3 for API v2.0. Source: automation-apis-using-s2s-authentication
3. Delegated flows (authorization code, implicit, ROPC) are supported but "can be configured to require MFA", which prevents unattended use. Source: automation-apis-using-s2s-authentication
4. Authorization URL: `https://login.microsoftonline.com/<your tenant domain>/oauth2/v2.0/authorize`. Token URL: `https://login.microsoftonline.com/<tenantId>/oauth2/v2.0/token`. Source: devenv-develop-connect-apps; automation-apis-using-s2s-authentication
5. Scope: `https://api.businesscentral.dynamics.com/.default`. Source: both pages above.
6. Token request for client credentials: POST form with grant_type=client_credentials, client_id, client_secret, scope. Source: automation-apis-using-s2s-authentication
7. Application permission for S2S API calls: `API.ReadWrite.All` (and `Automation.ReadWrite.All` for automation APIs). Delegated permission: `Financials.ReadWrite.All`. Admin center API: `AdminCenter.ReadWrite.All`. Source: automation-apis-using-s2s-authentication; devenv-develop-connect-apps; administration-center-api
8. After app registration, the app must also be set up inside BC: page "Microsoft Entra applications", Client ID, Description, State = Enabled, assign permission sets. Applications cannot get the SUPER permission set. Source: automation-apis-using-s2s-authentication
9. Admin consent: can be granted in the Entra admin center ("Grant admin consent") or from the BC web client ("Grant Consent", needs a redirect URI to `.../OAuthLanding.htm`). Pre-consent through the partner AdminAgents group is described. Source: automation-apis-using-s2s-authentication
10. For the admin center API, consent needs an Entra role such as Cloud Application Administrator; "Dynamics 365 Administrator" cannot grant consent. Source: administration-center-api
11. Per-user operational limits "are applied to all types of users in the same way" including application users (service principals). Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/administration/operational-limits-online
12. Token lifetime: NOT STATED IN DOCS (see top list).
13. Admin center API base: `https://api.businesscentral.dynamics.com`; sample path `/admin/v2.15/applications/BusinessCentral/environments`. Source: administration-center-api

## 4. Tenancy

1. Hierarchy: Entra tenant > environment (production or sandbox) > company. Source: api-endpoint-structure; environment-types (links to "tenant-environment-topology", not read).
2. The environment name goes in the URL. Source: endpoints-apis-for-dynamics
3. Listing environments, option A: `GET https://api.businesscentral.dynamics.com/environments/v1.2` returns `value[]` with aadTenantId, applicationFamily, type, name, countryCode, webServiceUrl, webClientLoginUrl, ringName. Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/webservices/api-get-environments
4. Listing environments, option B (admin center API): `GET {base}/admin/v2.15/applications/BusinessCentral/environments`. Source: administration-center-api
5. Company is chosen in the URL as `.../companies(<companyGuid>)/{endpoint}` or by query `?company=<companyGuid>`. Source: api-endpoint-structure
6. "All resources ... exist in the context of a parent company." The company id must be in the URL for resource calls. Source: devenv-develop-connect-apps
7. Listing companies: `GET <endpoint>/companies`. Fields: id (GUID), systemVersion, name, displayName, businessProfileId, plus timestamp, systemCreatedAt, systemCreatedBy, systemModifiedAt, systemModifiedBy. Only GET is supported on company. Source: .../resources/dynamics_company
8. Max companies per environment: 300. Source: operational-limits-online
9. Power BI doc example shows `?company=<company name>` (company by name in query). Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/webservices/web-service-performance
10. A delegated admin change does not trigger a webhook immediately (see section 7). Source: dynamics-subscriptions

## 5. Rate limits

All from https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/administration/operational-limits-online unless noted.

1. OData V4 max concurrent requests: 5 per user (queue wait up to 8 minutes, then `503 Service Temporarily Unavailable`).
2. OData V4 max connections (processed plus queued): 100 per user; over limit gives `429 Too Many Requests`.
3. OData V4 max request queue size: 95 per user; over limit gives `429`.
4. OData V4 rate: 6000 requests per 5-minute sliding window per user; over limit gives `429`. Old per-environment limits: sandbox 300 per minute, production 600 per minute.
5. Max page size: 20,000 entities; over limit gives `413 Request Entity Too Large`.
6. Max $batch size: 100 operations.
7. Max body size: 350 MB. Max file size 350 MB.
8. Operation timeout: 8 minutes; returns `408 Request Timeout` and the session is canceled.
9. Max webhook subscriptions: 200 (per environment, in that table).
10. The "Working with API limits" page says: request execution is limited to 10 minutes; on abort it returns `504 - Gateway Timeout`. This differs from the 8 minute / 408 figure above. Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/api-reference/v2.0/dynamics-rate-limits
11. Same page: 429 means limits exceeded; client "needs to adopt a retry logic while providing a cool off period" (regular, incremental, exponential back-off, randomization).
12. web-service-performance page says clients must handle 429, 503 and 504. Source: .../webservices/web-service-performance
13. Per-user limits were "rolled out gradually starting in late December 2023". Spreading work over several users or service principals raises throughput.
14. Retry-After / rate limit headers: NOT STATED IN DOCS.

## 6. Pagination, filtering, incremental sync

1. Filtering uses OData `$filter`, example: `?$filter=status eq 'Open' and totalAmountExcludingTax gt 1000.00`. Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-connect-apps-filtering
2. Incremental filter example from the doc: `GET /companies({{companyId}})/customers?$filter=lastModifiedDateTime gt 2019-08-18T20:05:51.603Z`. "If the returned dataset contains multiple pages, then pages must be fetched using the continuation tokens." Source: dynamics-rate-limits
3. Doc advises filtering on the last-modified system field for historical queries. Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/webservices/odata-client-performance
4. Doc says do NOT use `$top` with `$skip` for client-driven paging; use server-driven paging. `$top` alone is fine (use with `$orderby` for stable ranking). Source: odata-client-performance
5. `$select`, `$expand` (multi-level), `$batch` (including transactional with header `Isolation: snapshot`, from version 17.1) are supported. Source: dynamics-rate-limits; devenv-connect-apps-tips
6. Deep insert (nested entities in POST body) is supported. Source: dynamics-rate-limits
7. Header `Data-Access-Intent: ReadOnly` can be sent on GET to use a read replica. Source: devenv-connect-apps-tips
8. Special filter `journals.templateDisplayName` returns journals if the user gives no filter. Source: devenv-connect-apps-filtering
9. Delta links / change tracking: NOT STATED IN DOCS for REST. Push alternative: webhooks (section 7).
10. Deleted records: the only documented signal is a webhook notification with `changeType: deleted`. Source: dynamics-subscriptions
11. Max page size 20,000 (section 5). Default page size and nextLink name: NOT STATED IN DOCS.

## 7. Webhooks

Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/api-reference/v2.0/dynamics-subscriptions unless noted.

1. Create: `POST https://{businesscentralPrefix}/api/v2.0/subscriptions` with `notificationUrl`, `resource` (for example `/api/v2.0/companies(<id>)/customers`), optional `clientState` (up to 2048 characters). Success: `201 Created` with the subscription object (create page).
2. Handshake: BC calls the notificationUrl with a `validationToken` query parameter. Subscriber must return the token in the body with `200`. Mandatory on create and on renew.
3. Lifetime: "Subscriptions expire after three days, if not renewed before." Renew with `PATCH .../subscriptions({id})`, which also needs the handshake. `expirationDateTime` shows expiry.
4. Delete: DELETE the subscription.
5. Subscription fields: subscriptionId (string), notificationUrl, resource, timestamp, userId (GUID), lastModifiedDateTime, clientState, expirationDateTime, systemCreatedAt/By, systemModifiedAt/By. Source: .../resources/dynamics_subscriptions
6. Notification body: `{"value":[{subscriptionId, clientState, expirationDateTime, resource, changeType, lastModifiedDateTime}, ...]}`. One POST can carry notifications from several subscriptions.
7. changeType values: created, updated, deleted, collection. `collection` means many records changed; resource carries a $filter.
8. Delay: system waits 30 seconds after the first change before sending. If more than 1,000 records change in that window, one `collection` notification is sent.
9. Notifications carry no entity data, only the resource path.
10. Retries: "several retries ... over the next 36 hours" if the subscriber answers 408, 429 or 5xx. Any other code means no retry and the subscription is deleted.
11. Supported resources (v2.0): accounts, companyInformation, countriesRegions, currencies, customerPaymentJournals, customers, dimensions, employees, generalLedgerEntries, itemCategories, items, journals, paymentMethods, paymentTerms, purchaseInvoices, salesCreditMemos, salesInvoices, salesOrders, salesQuotes, shipmentMethods, unitsOfMeasure, vendors. List endpoint: `GET https://{businesscentralPrefix}/api/microsoft/runtime/beta/companies({{companyId}})/webhookSupportedResources`.
12. For document APIs, a line change notifies the header subscription.
13. Not supported for APIs with temporary source tables, composite keys, system tables, API queries, Job Queue Entry.
14. A change by a user who cannot schedule job queues is not notified until another user who can makes a change to the same table.
15. Delegated admin changes: no immediate notification; sent only after a licensed user changes an entity.
16. Power Automate cannot process `collection` notifications.
17. Payments, bank accounts, vendor payments, accounting periods, reports are not in the supported list above.

## 8. Errors

1. REST API responses use OData error codes in categories: BadRequest_*, Authentication_*, Authorization_*, Internal_*, Application_*. Source: https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/webservices/dynamics-error-codes
2. Examples listed: BadRequest_NotFound, BadRequest_ResourceNotFound, BadRequest_InvalidToken (concurrency token), BadRequest_RequiredParamNotProvided, Request_EntityChanged ("Another user has already changed the record."), Internal_CompanyNotFound, Internal_TenantUnavailable, Application_DialogException, Application_FieldValidationException, Authentication_InvalidCredentials, Unknown.
3. HTTP statuses stated elsewhere: 408, 413, 429, 503 (operational-limits-online); 504 (dynamics-rate-limits); 405 for on-premises when OData/API/SOAP is turned off (dynamics-error-codes); 201 on create and 200 on update (create/update pages); 204 for bound actions (resource pages).
4. Error body JSON shape for OData endpoints: NOT STATED IN DOCS on the pages read. (The admin center API, a different API, returns `{code, message, target?, extensionData?, clientError?[]}`. Source: administration-center-api.)
5. Error messages follow `Accept-Language`. Source: devenv-connect-apps-tips

## 9. Data conventions

1. Ids: every resource has `id` of type GUID; GUID format shown as `CDEF7890-ABCD-0123-1234-567890ABCDEF`, invalid format gives Application_InvalidGUID. Source: resource pages; dynamics-error-codes
2. Posted documents: `id` of a posted sales or purchase invoice may differ from the record `systemId`; map via `.../microsoft/automate/v1.0/companies({id})/postedSalesInvoices({systemId})` and read `apiId`. Source: .../resources/dynamics_salesinvoice and dynamics_purchaseinvoice
3. Types used: `date` (example "2019-01-15"), `datetime` (example "2020-08-21T00:25:58.337Z"), `decimal`, `boolean`, `string`, `GUID`, `integer`, `int64`, `stream`. Source: resource pages and create example.
4. Updates: PATCH requires `If-Match` header: "Required. When this request header is included and the eTag provided doesn't match the current tag ... will not be updated." Sample uses `If-Match: *`. Source: .../api/dynamics_customer_update; automation-apis-using-s2s-authentication
5. Currency: `currencyCode` (string) and `currencyId` (GUID). A zero GUID `00000000-0000-0000-0000-000000000000` appears for "no currency" in examples. Source: salesInvoice create example
6. Currency resource has amountDecimalPlaces (string) and amountRoundingPrecision (decimal). Source: .../resources/dynamics_currency
7. Tax: `pricesIncludeTax`, `totalAmountExcludingTax`, `totalTaxAmount`, `totalAmountIncludingTax` on documents (read-only totals). Source: salesInvoice
8. Every main resource has read-only `lastModifiedDateTime`.
9. Custom `systemId` can be supplied on create in v2.0. Source: transition-to-api-v2.0
10. Trial balance debit/credit fields are typed string, not decimal. Source: .../resources/dynamics_trialbalance

## 10. Objects

Base for all: `{prefix}/api/v2.0/companies({companyId})/...`. Methods listed per page; "bound actions" are called as `POST .../{resource}({id})/Microsoft.NAV.{action}` and return 204.

### a. Company information
- `companyInformation`: GET, PATCH. Source: .../resources/dynamics_companyinformation
- Fields: id GUID, displayName, addressLine1, addressLine2, city, state, country, postalCode, phoneNumber, faxNumber, email, website, taxRegistrationNumber, currencyCode (string, "default currency code"), currentFiscalYearStartDate (date, read-only), industry, picture (stream), experience, lastModifiedDateTime.
- Base currency: the page calls `currencyCode` "the default currency code"; the word "base currency" is not used (NOT STATED IN DOCS).
- `accountingPeriods`: GET only. Fields: id, startingDate (date), name, newFiscalYear (boolean), closed (boolean), dateLocked (boolean), lastModifiedDateTime. Source: .../resources/dynamics_accountingperiod
- `generalLedgerSetup` exists in the company navigation list (fields not read).

### b. Accounts
- `accounts`: GET only (no POST/PATCH/DELETE listed). Navigation: trialBalance. Source: .../resources/dynamics_account
- Fields: id, number, displayName, category (NAV.glAccountCategory), subCategory (string), blocked (boolean), accountType (NAV.glAccountType), directPosting (boolean), netChange (decimal), consolidationTranslationMethod, consolidationDebitAccount, consolidationCreditAccount, excludeFromConsolidation, lastModifiedDateTime.
- category values: " ", "Assets", "Liabilities", "Equity", "Income", "Cost of Goods Sold", "Expense".
- accountType values: "Posting", "Heading", "Total", "Begin Total", "End Total".
- subCategory values: NOT STATED IN DOCS.

### c. Customers and vendors
- `customers`: GET, POST, PATCH, DELETE. Navigation: currency, paymentTerm, shipmentMethod, paymentMethod, customerFinancialDetail, picture, defaultDimensions, agedAccountsReceivable, contactsInformation, documentAttachments. Source: .../resources/dynamics_customer
- Customer fields: id, number, displayName, type (NAV.contactType: "Company" or "Person"), addressLine1, addressLine2, city, state, country, postalCode, phoneNumber, email, website, salespersonCode, balanceDue (decimal), creditLimit (decimal), taxLiable (boolean), taxAreaId (GUID), taxAreaDisplayName, taxRegistrationNumber, currencyId, currencyCode, paymentTermsId, shipmentMethodId, paymentMethodId, blocked (" ", "Ship", "Invoice", "All"), lastModifiedDateTime.
- `vendors`: GET, POST, PATCH, DELETE. Source: .../resources/dynamics_vendor
- Vendor fields: id, number, displayName, addressLine1, addressLine2, city, state, country, postalCode, phoneNumber, email, website, taxRegistrationNumber, currencyId, currencyCode, irs1099Code (US only), paymentTermsId, paymentMethodId, taxLiable, blocked (" ", "Payment", "All"), balance (decimal), lastModifiedDateTime.
- Also in company navigation: contacts, contactsInformation, customerFinancialDetails, paymentTerms, paymentMethods, shipmentMethods, countriesRegions.

### d. Items
- `items`: GET, POST, PATCH, DELETE. Navigation: itemCategory, inventoryPostingGroup, generalProductPostingGroup, unitOfMeasure, picture, defaultDimensions, itemVariants, documentAttachments. Source: .../resources/dynamics_item
- Fields: id, number, displayName, displayName2, type (NAV.itemType: "Inventory", "Service", "Non-Inventory"), itemCategoryId, itemCategoryCode, blocked (boolean), gtin, inventory (decimal, read-only), unitPrice (decimal), priceIncludesTax (boolean), unitCost (decimal), taxGroupId (GUID), taxGroupCode, baseUnitOfMeasureId, baseUnitOfMeasureCode, generalProductPostingGroupId/Code, inventoryPostingGroupId/Code, lastModifiedDateTime.

### e. Tax groups and tax areas
- `taxGroups`: GET, POST, PATCH, DELETE. Fields: id, code, displayName, taxType (NAV.taxBufferType: "Sales Tax" or "VAT"), lastModifiedDateTime. Source: .../resources/dynamics_taxgroup
- `taxAreas`: GET, POST, PATCH, DELETE. Same fields. Source: .../resources/dynamics_taxarea
- No tax rate field on either resource page (NOT STATED IN DOCS).

### f. Sales invoices
- `salesInvoices`: GET, POST, PATCH, DELETE. Source: .../resources/dynamics_salesinvoice
- Bound actions: cancel, cancelAndSend, makeCorrectiveCreditMemo, post, postAndSend, send.
- Navigation: customer, currency, dimensionValue, paymentTerm, shipmentMethod, dimensionSetLines, salesInvoiceLines, pdfDocument, attachments, documentAttachments.
- Fields: id, number, externalDocumentNumber, invoiceDate, postingDate, dueDate, promisedPayDate, customerPurchaseOrderReference, customerId, customerNumber, customerName, billTo*/sellTo*/shipTo* address fields (Name, AddressLine1, AddressLine2, City, Country, State, PostCode), currencyId, currencyCode, shortcutDimension1Code, shortcutDimension2Code, orderId, orderNumber, paymentTermsId, shipmentMethodId, salesperson, disputeStatusId, disputeStatus, pricesIncludeTax, remainingAmount (decimal), discountAmount, discountAppliedBeforeTax, totalAmountExcludingTax, totalTaxAmount, totalAmountIncludingTax, status, lastModifiedDateTime, phoneNumber, email.
- status (NAV.invoiceEntityAggregateStatus): " ", "Draft", "In Review", "Open", "Paid", "Canceled", "Corrective".
- A POST creates a document with `status: "Draft"` (create example, `201 Created`). Posting is the `post` bound action. Source: .../api/dynamics_salesinvoice_create
- Lines: `salesInvoiceLines` (line fields not read).

### g. Sales credit memos
- `salesCreditMemos`: GET, POST, PATCH, DELETE. Bound actions: cancel, cancelAndSend, post, postAndSend, send. Source: .../resources/dynamics_salescreditmemo
- Fields as invoice but with creditMemoDate (no invoiceDate), plus invoiceId, invoiceNumber (linked invoice), customerReturnReasonId. status (NAV.salesCrMemoEntityBufferStatus): "Draft", "In Review", "Open", "Canceled", "Corrective", "Paid".
- Lines: `salesCreditMemoLines`.

### h. Purchase invoices and credit memos
- `purchaseInvoices`: GET, POST, PATCH, DELETE. Bound action: post (only). Source: .../resources/dynamics_purchaseinvoice
- Fields: id, number, postingDate, invoiceDate, dueDate, vendorInvoiceNumber, vendorId, vendorNumber, vendorName, payTo*/buyFrom*/shipTo* fields, shortcutDimension1Code, shortcutDimension2Code, currencyId, currencyCode, orderId, orderNumber, purchaser, pricesIncludeTax, discountAmount, discountAppliedBeforeTax, totalAmountExcludingTax, totalTaxAmount, totalAmountIncludingTax, status (same enum as sales invoice), lastModifiedDateTime. Lines: `purchaseInvoiceLines`.
- `purchaseCreditMemos`: GET, POST, PATCH, DELETE. Bound actions: cancel, post. Source: .../resources/dynamics_purchasecreditmemo
- Fields: id, number, creditMemoDate, postingDate, dueDate, vendorId, vendorNumber, vendorName, vendorCreditMemoNumber, payTo*/buyFrom* fields, currency fields, paymentTermsId, shipmentMethodId, purchaser, totals, status (NAV.purchCrMemoEntityStatus, values not listed), invoiceId, invoiceNumber, vendorReturnReasonId. Lines: `purchaseCreditMemoLines`.

### i. Customer payments and vendor payments
- `customerPayments`: GET, POST, PATCH, DELETE. Source: .../resources/dynamics_customerpayment
- Fields: id, journalId, journalDisplayName, lineNumber, customerId, customerNumber, postingDate, documentNumber, externalDocumentNumber, amount (decimal), appliesToInvoiceId (GUID), appliesToInvoiceNumber, description, comment, lastModifiedDateTime.
- `vendorPayments`: GET, POST, PATCH, DELETE. Same shape with vendorId, vendorNumber. Navigation includes applyVendorEntries. Source: .../resources/dynamics_vendorpayment
- A payment is a line in a payment journal (`customerPaymentJournals`, `vendorPaymentJournals`). It applies to one invoice through appliesToInvoiceId or appliesToInvoiceNumber. No bound action on payment pages; posting is on the journal (see j; the journal-level post action for payment journals was not read).
- There is no separate payment object that is already posted; "posted payment" endpoints: NOT STATED IN DOCS.

### j. Journals
- `journals`: GET, POST, PATCH, DELETE. Bound action: post (posts the journal batch). Navigation: journalLines. Source: .../resources/dynamics_journal
- Journal fields: id, code, displayName, templateDisplayName, lastModifiedDateTime, balancingAccountId, balancingAccountNumber.
- `journalLines`: GET, POST, PATCH, DELETE. Navigation: journal, account, attachments, dimensionSetLines. Source: .../resources/dynamics_journalline
- Journal line fields: id, journalId, journalDisplayName, lineNumber (integer), accountType (NAV.genJournalAccountType: "G/L Account", "Customer", "Vendor", "Bank Account", "Fixed Asset", "IC Partner", "Employee"), accountId, accountNumber, postingDate, documentNumber, externalDocumentNumber, amount (decimal), description, comment, taxCode, balanceAccountType (same enum), balancingAccountId, balancingAccountNumber, lastModifiedDateTime.
- `generalLedgerEntries`: GET only. Fields: id, entryNumber (integer), postingDate, documentNumber, documentType (" ", "Payment", "Invoice", "Credit Memo", "Finance Charge Memo", "Reminder", "Refund"), accountId, accountNumber, description, debitAmount, creditAmount, additionalCurrencyDebitAmount, additionalCurrencyCreditAmount, lastModifiedDateTime. Source: .../resources/dynamics_generalledgerentry

### k. Bank accounts and transactions
- `bankAccounts`: GET, POST, PATCH, DELETE. Fields: id, number, displayName, lastModifiedDateTime, bankAccountNumber, blocked, currencyCode, currencyId, iban, intercompanyEnabled. Source: .../resources/dynamics_bankaccount
- Bank transactions / ledger entries / statement lines: NOT STATED IN DOCS (pages checked: bankAccount, company navigation).

### l. Currencies and exchange rates
- `currencies`: GET, POST, PATCH, DELETE. Fields: id, code, displayName, symbol, amountDecimalPlaces (string), amountRoundingPrecision (decimal), lastModifiedDateTime. Source: .../resources/dynamics_currency
- `currencyExchangeRates`: GET only. Fields: id, currencyCode, startingDate (date), exchangeRateAmount, relationalCurrencyCode, relationalExchangeRateAmount, lastModifiedDateTime. Source: .../resources/dynamics_currencyexchangerate

### m. Dimensions
- `dimensions`: GET only. Navigation: dimensionValues. Fields: id, code, displayName, consolidationCode, lastModifiedDateTime. Source: .../resources/dynamics_dimension
- `dimensionValues` and `dimensionSetLines` (on documents), `defaultDimensions` (on customers, vendors, items) exist in navigation lists; shortcutDimension1Code and shortcutDimension2Code are string fields on documents. Field lists for these were not read.

### n. Attachments
- `documentAttachments`: GET, POST, PATCH, DELETE. Source: .../resources/dynamics_documentattachment
- Fields: id, fileName, byteSize (integer), attachmentContent (stream), parentType (NAV.attachmentEntityBufferDocumentType: " ", "Journal", "Sales Order", "Sales Quote", "Sales Credit Memo", "Sales Invoice", "Purchase Invoice"), parentId (GUID), lineNumber, documentFlowSales, documentFlowPurchase, lastModifiedDateTime.
- Parents in navigation: item, customer, vendor, salesInvoice, employee, salesOrder, salesQuote, salesCreditMemo, purchaseInvoice, project, purchaseOrder, purchaseCreditMemo.
- `attachments` (older): GET, POST, PATCH, DELETE; defined as an Incoming Document (table 130); GET needs `$filter=parentId eq {id} and parentType eq 'Journal'`. Fields: id, parentId, fileName, byteSize, attachmentContent, lastModifiedDateTime, parentType. Source: .../resources/dynamics_attachment and .../api/dynamics_attachment_get
- `pdfDocument` is a navigation on sales and purchase documents; `GET .../salesInvoices({id})/pdfDocument({id})/content` returns a PDF (`200 OK`). Source: devenv-connect-apps-tips
- Content upload mechanics (PATCH of stream, content-type): NOT STATED IN DOCS on pages read.

## 11. Reports

Each is `GET` only under `.../companies({id})/`. Source for all: the resource pages under https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/api-reference/v2.0/resources/

1. `trialBalances` (dynamics_trialbalance): accountId, number, accountType, display, totalDebit, totalCredit, balanceAtDateDebit, balanceAtDateCredit (all four typed string), dateFilter (date). Navigation: account.
2. `balanceSheets` (dynamics_balancesheet): id, lineNumber, display, balance (decimal), lineType, indentation, dateFilter.
3. `incomeStatements` (dynamics_incomestatement): id, lineNumber, display, netChange (decimal), lineType, indentation, dateFilter.
4. `cashFlowStatements` (dynamics_cashflowstatement): same shape as income statement.
5. `retainedEarningsStatements` is listed in company navigation (fields not read).
6. `agedAccountsReceivables` (dynamics_agedaccountsreceivable): customerId, customerNumber, name, currencyCode, balanceDue, currentAmount, period1Label/Amount, period2Label/Amount, period3Label/Amount, agedAsOfDate (date), periodLengthFilter (string).
7. `agedAccountsPayables` is listed in company navigation (fields not read; assumed analogous but NOT STATED).
8. `generalLedgerEntries`: see section 10j.
9. How a client passes the date filter for these reports: NOT STATED IN DOCS on the pages read (only a `dateFilter` response field).
10. Company-level and per-customer/vendor navigation exist for the aged reports.

## 12. Known gaps and quirks

1. Sales invoice POST creates a Draft; totals are zero until lines exist (create example shows totals 0). Source: dynamics_salesinvoice_create
2. `id` of posted documents may differ from `systemId` (see section 9.2). Source: salesInvoice page note.
3. accounts, dimensions, currencyExchangeRates, accountingPeriods, generalLedgerEntries: GET only. Source: their resource pages.
4. Trial balance amounts typed string. Source: dynamics_trialbalance
5. Doc inconsistency: timeout is 8 minutes with 408 (operational-limits-online) versus 10 minutes with 504 (dynamics-rate-limits).
6. Doc typos: purchaseInvoice buyFrom fields have wrong descriptions (buyFromCountry "Buy from state"). Source: dynamics_purchaseinvoice
7. Do not insert child records of one parent in parallel; locks occur. Use $batch. Source: web-service-performance
8. Webhooks: notifications may be delayed 30 s; line changes notify the header; collection notifications for more than 1,000 changes. Source: dynamics-subscriptions
9. Sandbox copies disable all webhooks. Source: environment-types
10. Webhook not available for payments, bank accounts, periods. Source: dynamics-subscriptions supported list
11. Outbound HTTP from extensions blocked by default in sandbox. Source: environment-types
12. S2S works only if the Entra app is also registered and enabled inside BC with permission sets. Source: automation-apis-using-s2s-authentication
13. The GET attachments example in the v2.0 page uses an `/api/v1.0/` path in its sample. Source: dynamics_attachment_get
14. Extending standard APIs is not possible. Source: API v2.0 landing page.
15. The methods tables of customer and vendorPayment list GET twice (duplicate row, no extra behavior stated). Source: dynamics_customer, dynamics_vendorpayment

## 13. Official SDKs

1. NOT STATED IN DOCS: no client SDK for the REST API on the pages read. The docs say "Any coding language capable of calling REST APIs can be used". Source: API v2.0 landing page.
2. Docs point to Microsoft identity libraries (MSAL) for tokens and to samples in https://github.com/microsoft/BCTech/tree/master/samples (OAuth2Flows, PSOAuthBCAccess, VSCRestClientOAuthBCAccess). Source: automation-apis-using-s2s-authentication
3. AL source of the API pages: https://github.com/microsoft/ALAppExtensions/tree/main/Apps/W1/APIV2/app/src/pages. Source: API v2.0 landing page.
4. OpenAPI file only for v1.0 (see section 1.15).

## 14. Sources

All fetched with WebFetch on 2026-12-21. Prefix `https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/`:
- api-reference/v2.0/
- api-reference/v2.0/enabling-apis-for-dynamics-nav
- api-reference/v2.0/endpoints-apis-for-dynamics
- api-reference/v2.0/dynamics-rate-limits
- api-reference/v2.0/dynamics-subscriptions
- api-reference/v2.0/transition-to-api-v2.0
- api-reference/v2.0/dynamics-open-api
- api-reference/v2.0/api/dynamics_salesinvoice_create
- api-reference/v2.0/api/dynamics_customer_update
- api-reference/v2.0/api/dynamics_subscriptions_create
- api-reference/v2.0/api/dynamics_attachment_get
- api-reference/v2.0/resources/ : dynamics_company, dynamics_companyinformation, dynamics_account, dynamics_customer, dynamics_vendor, dynamics_item, dynamics_taxgroup, dynamics_taxarea, dynamics_salesinvoice, dynamics_salescreditmemo, dynamics_purchaseinvoice, dynamics_purchasecreditmemo, dynamics_customerpayment, dynamics_vendorpayment, dynamics_journal, dynamics_journalline, dynamics_bankaccount, dynamics_currency, dynamics_currencyexchangerate, dynamics_dimension, dynamics_documentattachment, dynamics_attachment, dynamics_accountingperiod, dynamics_trialbalance, dynamics_balancesheet, dynamics_incomestatement, dynamics_agedaccountsreceivable, dynamics_cashflowstatement, dynamics_generalledgerentry, dynamics_subscriptions
- developer/devenv-develop-connect-apps
- developer/devenv-connect-apps-tips
- developer/devenv-connect-apps-filtering
- webservices/api-endpoint-structure
- webservices/api-get-environments
- webservices/dynamics-error-codes
- webservices/web-service-performance
- webservices/odata-client-performance
- administration/operational-limits-online
- administration/automation-apis-using-s2s-authentication
- administration/administration-center-api
- administration/tenant-admin-center-environments
- administration/environment-types

Returned 404 (guessed URLs, not used): .../api/dynamics_salesinvoice, .../api/dynamics_company, .../api/dynamics_subscription, .../dynamics-tracking-changes, .../dynamics-paging, .../dynamics-error-codes (under api-reference), webservices/odata-optimistic-concurrency, webservices/use-odata-uris, resources/... none else. No site blocked fetches.
