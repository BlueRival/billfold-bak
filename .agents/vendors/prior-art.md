# Open-source accounting integration projects (fact gathering)

Data pulled 2026-12-12. Sources: GitHub REST API (https://api.github.com/repos/<owner>/<repo>, .../commits, .../releases/latest, .../contents/<file>) and npm registry (https://registry.npmjs.org/<pkg>). "Last commit" = newest commit on default branch. Systems: QBO=QuickBooks Online, Xero, Intacct=Sage Intacct, NS=NetSuite, Zoho=Zoho Books, FB=FreshBooks.
Nothing was installed or run. Items marked "not verified" were not read from a source.

## 1. Nango (NangoHQ/nango)
- URL: https://github.com/NangoHQ/nango (API: https://api.github.com/repos/NangoHQ/nango)
- License: Elastic License 2.0 (ELv2). LICENSE file begins "Elastic License 2.0 (ELv2)" (https://github.com/NangoHQ/nango/blob/master/LICENSE). GitHub reports SPDX NOASSERTION. README: "Nango is available under the Elastic License" (https://github.com/NangoHQ/nango/blob/master/README.md).
- Limits: ELv2 text: "You may not provide the software to third parties as a hosted or managed service, where the service provides users with access to any substantial set of the features or functionality of the software." Also no circumventing license-key functionality. Embedding in own product and internal use are allowed by the text; offering Nango itself as a service is not.
- Language: TypeScript. Stars 13446, open issues 147 (API). Last commit 2026-12-12. Latest release v0.72.8, 2026-12-08 (https://api.github.com/repos/NangoHQ/nango/releases/latest).
- Form: platform/server you run (docker-compose; https://github.com/NangoHQ/nango/blob/master/docs/guides/platform/self-hosting/self-hosting.mdx) or Nango Cloud. Has node client in packages/node-client.
- Free self-host feature table (same doc): API Auth yes, Proxy yes; "Pre-built syncs, tools & triggers" No; Syncs No; Tool calls No; Webhooks No (free self-hosted). Those are listed as Enterprise (BYOC/Self-Managed)/Cloud only.
- Coverage: QuickBooks documented with pre-built tools (https://github.com/NangoHQ/nango/blob/master/docs/snippets/generated/quickbooks/PreBuiltUseCases.mdx): create/get/list for account, bill, credit memo, customer, deposit, estimate, invoice, item, journal entry, payment, purchase order, vendor. So QBO read and write. Other five systems: not verified individually (README claims "1,800+ APIs", https://github.com/NangoHQ/nango/blob/master/README.md).
- Unified model: README lists "API unification: Normalize APIs to your own universal schema" (you define the schema); no fixed vendor-neutral accounting model found. The QBO tools above are per-vendor.
- Separate integration-templates repo: https://github.com/NangoHQ/integration-templates returns 404 (templates now live in the Nango platform); not verified where source is.

## 2. Airbyte (airbytehq/airbyte) and its connectors
- URL: https://github.com/airbytehq/airbyte
- License: root LICENSE = Elastic License 2.0 (https://github.com/airbytehq/airbyte/blob/master/LICENSE); each of the five connectors' metadata.yaml says "license: ELv2" (links below). GitHub SPDX NOASSERTION. README shows both "MIT" and "ELv2" badges and says "See the LICENSE file ... and our FAQ" (https://github.com/airbytehq/airbyte/blob/master/README.md); I did not find an MIT file covering these connectors, so the connector files declare ELv2.
- Limits: ELv2 (no hosted/managed service offering of substantial features).
- Language: Python repo; connectors are low-code YAML manifests (manifest-only) except NetSuite (Python CDK).
- Stars 22520, open issues 2914. Last commit 2026-12-12. Latest platform release v2.0.0, 2025-10-15 (releases/latest). Connectors release by Docker tag, not GitHub release.
- Form: whole platform you run (or Airbyte Cloud). Connectors are Docker images; can be run alone with the Airbyte CDK / PyAirbyte (not verified).
- Read-only: these are source connectors (extract only).
- Unified model: no. Each source emits its own stream schemas.

Connector facts (metadata.yaml at https://github.com/airbytehq/airbyte/blob/master/airbyte-integrations/connectors/<name>/metadata.yaml; last commit via commits API with path filter):
- source-quickbooks: QBO. v5.4.0, generally_available, supportLevel certified, low-code manifest. Last commit touching dir 2026-11-04.
- source-xero: Xero. v2.1.6, beta, community, low-code manifest + components.py. Last commit 2026-11-05.
- source-netsuite: NS. v0.1.29, alpha, community, Python CDK. Last commit 2026-10-27.
- source-zoho-books: Zoho. v0.0.74, alpha, community, manifest-only. Last commit 2026-11-10.
- source-freshbooks: FB. v0.0.76, alpha, community, manifest-only. Last commit 2026-11-17.
- Sage Intacct: no connector in the directory listing (only source-sage-hr, which is a different product).

## 3. Singer taps
Common: read-only extractors, Python, library-style CLIs that run under a Singer runner (e.g. Meltano); no unified model.
- singer-io/tap-quickbooks: https://github.com/singer-io/tap-quickbooks. License AGPL-3.0 (GitHub SPDX; LICENSE file "GNU AFFERO GENERAL PUBLIC LICENSE" not re-read for this repo). QBO. Stars 19, open issues 15. Last commit 2026-06-12. No GitHub releases (404); latest tag v2.5.0. AGPL limit: network-use copyleft.
- singer-io/tap-xero: https://github.com/singer-io/tap-xero. AGPL-3.0. Xero. Stars 22, issues 19. Last commit 2026-07-27. No GitHub releases; latest tag v2.6.0.
- hotgluexyz/tap-quickbooks: https://github.com/hotgluexyz/tap-quickbooks. AGPL-3.0. QBO. Stars 5, issues 9. Last commit 2026-12-10. Release v1.6.51, 2026-11-04.
- hotgluexyz/tap-netsuite: https://github.com/hotgluexyz/tap-netsuite. AGPL-3.0. NS. Stars 14, issues 11. Last commit 2026-10-20. Release v1.5.20, 2023-05-29. (Also hotgluexyz/tap-netsuite-rest, pushed 2026-12-03, not examined.)
- hotgluexyz/tap-xero: https://github.com/hotgluexyz/tap-xero. AGPL-3.0. Xero. Stars 0, issues 5. Last commit 2026-10-06. Release v2.3.5, 2026-06-29.
- hotgluexyz/tap-zohobooks (https://github.com/hotgluexyz/tap-zohobooks, no license reported, pushed 2026-04-30) exists; not examined further. No FreshBooks tap found in GitHub search "tap-freshbooks". Intacct tap: not found.
- Source for list data: https://api.github.com/repos/<repo>, .../commits?per_page=1, .../tags.

## 4. Meltano (framework, for running taps)
- https://github.com/meltano/meltano. License MIT (GitHub SPDX). Python. Stars 2695, issues 170. Last commit 2026-12-12 (pushed_at). Release v4.4.1, 2026-10-07. Runs taps/targets; platform/CLI you run. Not itself an accounting client.
- Meltano SDK https://github.com/meltano/sdk: Apache-2.0, Python, stars 122, issues 159, last commit 2026-12-12, release v0.54.9, 2026-10-19. Library for writing taps.

## 5. Panora (panoratech/Panora)
- https://github.com/panoratech/Panora. License AGPL-3.0 (LICENSE begins "GNU AFFERO GENERAL PUBLIC LICENSE Version 3"). TypeScript (NestJS). Stars 1033, issues 66. ARCHIVED (archived: true). Last commit 2025-10-14. Latest release @panora/frontend-sdk@1.2.0, 2024-07-27. README: "The OSS Product was sunset."
- Form: server you run. Has a unified-API design with an accounting vertical; connection services in packages/api/src/@core/connections/accounting/services for freshbooks, quickbooks, sage (path listing via git trees API, https://api.github.com/repos/panoratech/Panora/git/trees/main?recursive=1). Xero, NetSuite, Zoho: no matches in that path filter (not found, not conclusive).
- Unified objects: not read; accounting unified model exists (@core/accounting dir seen in contents listing) but object list not verified.
- Limits: AGPL-3.0 network copyleft, plus archived/sunset.

## 6. Corsair (corsairdev/corsair)
- https://github.com/corsairdev/corsair. License Apache-2.0 (LICENSE tail shows Apache boilerplate; GitHub SPDX NOASSERTION; npm packages say Apache-2.0). TypeScript. Stars 15578, issues 366. Last commit 2026-12-12. No GitHub releases (404).
- Form: self-hostable integration platform plus npm plugins; README: "Corsair is a fully-featured product integration platform" and "Open source ... Self-host it, or use Hub" (https://github.com/corsairdev/corsair/blob/main/README.md).
- Per-vendor npm plugin packages all v0.1.0 (young): @corsair-dev/quickbooks, @corsair-dev/xero, @corsair-dev/netsuite, @corsair-dev/zohobooks (0.1.1), @corsair-dev/freshbooks, @corsair-dev/sageintacct (https://registry.npmjs.org/@corsair-dev/<name>). So all six names exist.
- Xero plugin endpoints dir lists accounts, invoices, contacts, payments, journals, purchase-orders, bank-transactions, credit-notes, reports, etc. (read and write not verified per endpoint) (https://github.com/corsairdev/corsair/tree/main/packages/xero/endpoints). QBO endpoints dir lists accounts, company, catalog, models.
- Unified model: "One syntax for every integration" (same call style); data models are per-integration schemas, not one cross-vendor accounting model (inferred from per-plugin schema dirs; not proven).

## 7. Apideck (open pieces only)
- Unified API itself is a hosted proprietary service (not verified in repo; not open source).
- apideck-libraries/node-sdk: https://github.com/apideck-libraries/node-sdk. SPDX NOASSERTION ("other"). TypeScript. ARCHIVED. Stars 11, issues 6. Last release 3.1.1, 2023-12-11. Last push 2025-05-30. Client for the hosted API.
- apideck-libraries/openapi-specs: https://github.com/apideck-libraries/openapi-specs, MIT, stars 7, pushed 2026-12-11. Contains the Accounting API spec (contents not read).
- apideck-libraries/vault-core: MIT, pushed 2026-11-13 (UI for connection management). apideck-libraries/mcp: MIT, pushed 2026-12-11. apideck-samples/accounting: pushed 2026-07-03, no license.
- Source: https://api.github.com/repos/apideck-libraries/<repo>.

## 8. Unified.to
- No open-source repository found by GitHub search for "unified accounting"; not documented. (search run via gh search repos)

## 9. XeroAPI/xero-node (single vendor)
- https://github.com/XeroAPI/xero-node. License MIT. TypeScript. Xero only (accounting, assets, files, projects, payroll APIs; Xero's own SDK). Read and write. Stars 265, issues 53. Last commit 2026-12-03. Release 21.0.0, 2026-12-03. Library to import. Unified: no. Source: API + https://registry.npmjs.org/xero-node (21.0.0).
- XeroAPI/xero-mcp-server: https://github.com/XeroAPI/xero-mcp-server, MIT, stars 401, issues 117, last commit 2026-11-09, release v0.0.18 2026-11-10; MCP server you run.

## 10. QuickBooks Online single-vendor clients
- intuit/oauth-jsclient: https://github.com/intuit/oauth-jsclient. Apache-2.0. JavaScript. Intuit's official OAuth client only (not an accounting data client). Stars 148, issues 21. Last release 4.2.5, 2026-07-15 (also pushed that date).
- mcohen01/node-quickbooks: https://github.com/mcohen01/node-quickbooks. License ISC (package.json "license": "ISC"; no LICENSE file in root listing; GitHub SPDX empty). JavaScript with index.d.ts. QBO read and write. Stars 369, issues 42. Last commit 2026-03-29. No GitHub releases; npm 2.0.50 (2026-03-29). Library.
- pbrink231/quickbooks-node-promise: https://github.com/pbrink231/quickbooks-node-promise. ISC. TypeScript. Stars 12, issues 5. Last commit 2026-07-13. No GitHub releases; npm 3.3.15 (2026-07-13).
- Nytely-Official/quickbooks-api: https://github.com/Nytely-Official/quickbooks-api. MIT. TypeScript. Stars 10, issues 4. Last commit 2026-11-30. No GitHub releases; npm 0.13.0 (2026-11-30).
- apigrate/quickbooks: https://github.com/apigrate/quickbooks. Apache-2.0. JavaScript. Stars 21, issues 3. Last commit 2026-03-03. Release v4.3, 2023-07-12; npm 4.6.0.
- Read/write for the last three: not verified.

## 11. NetSuite single-vendor clients
- julbrs/netsuite-api-client: https://github.com/julbrs/netsuite-api-client. MIT. TypeScript. NS REST/SuiteQL client. Stars 18, issues 9. Last commit 2026-09-22. Release v1.1.1, 2026-09-22. Read/write: not verified.
- hightouchio/typesuite: MIT, JS, stars 2, last commit 2021-08-03, effectively dormant (https://github.com/hightouchio/typesuite).
- Oracle @oracle/netsuite-uif-types (npm 10.0.0, 2026-09-10) is SuiteCloud SDK typings, not an API client (https://registry.npmjs.org/@oracle/netsuite-uif-types).

## 12. Sage Intacct single-vendor clients
- intacct/intacct-sdk-js: https://github.com/intacct/intacct-sdk-js. Apache-2.0. TypeScript. Official (Intacct org) XML gateway SDK. Stars 31, issues 35. Last commit 2026-03-30. Release v2.2.1, 2022-09-19.
- fylein/sageintacct-sdk-py: https://github.com/fylein/sageintacct-sdk-py. MIT. Python. Stars 32, issues 2. Last commit 2026-10-14. Release 1.28.1, 2026-04-20.
- Read/write: not verified for either.

## 13. FreshBooks and Zoho Books single-vendor clients
- freshbooks/freshbooks-nodejs-sdk: https://github.com/freshbooks/freshbooks-nodejs-sdk. MIT. TypeScript. Official. FB. Stars 12, issues 34. Last commit 2026-12-08. Release @freshbooks/api@4.1.0, 2024-09-11. Read/write not verified.
- Zoho Books: trieb-work/zoho-ts repo URL returns 404 (npm @trieb.work/zoho-ts 0.9.1, 2023-09-14, https://registry.npmjs.org/@trieb.work/zoho-ts). ahsanaasim/zoho-books-js (npm zoho-books-js 1.0.12, 2023-03-26) not examined. No actively maintained Zoho Books JS client found.

## 14. Other unified accounting repo found (none of the six systems)
- erp-mafia/unified-accounting-api: https://github.com/erp-mafia/unified-accounting-api. MIT. TypeScript. Stars 15, issues 0. Last commit 2026-08-03. Covers Fortnox, Visma eAccounting, Briox, Bokio, Bjorn Lunden only (README), so none of the six. Stateless gateway; also importable SDK. Unified objects: SalesInvoices, SupplierInvoices, Customers, Suppliers, Journals, AccountingAccounts, CompanyInformation. Useful only as a design reference.
- GitHub searches for "unified accounting api open source" and "quickbooks xero sage intacct netsuite zoho books freshbooks" returned no other relevant repos.

## Summary table

| # | Project | License (as found) | Lang | Systems covered | R/W | Unified model | Last commit | Last release | Stars | Open issues | Library or platform | Commercial/embedded limits |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Nango | ELv2 | TS | QBO confirmed; others not verified | R/W (QBO tools) | User-defined schema only | 2026-12-12 | v0.72.8 2026-12-08 | 13446 | 147 | Platform (server) | ELv2: no hosted service; free self-host lacks syncs/tools |
| 2 | Airbyte platform | ELv2 | Python/Java | see 2a-2e | Read | No | 2026-12-12 | v2.0.0 2025-10-15 | 22520 | 2914 | Platform | ELv2 |
| 2a | source-quickbooks | ELv2 | manifest | QBO | Read | No | 2026-11-04 | tag 5.4.0 | n/a | n/a | Connector image | ELv2 |
| 2b | source-xero | ELv2 | manifest | Xero | Read | No | 2026-11-05 | tag 2.1.6 | n/a | n/a | Connector image | ELv2 |
| 2c | source-netsuite | ELv2 | Python | NS | Read | No | 2026-10-27 | tag 0.1.29 | n/a | n/a | Connector image | ELv2 |
| 2d | source-zoho-books | ELv2 | manifest | Zoho | Read | No | 2026-11-10 | tag 0.0.74 | n/a | n/a | Connector image | ELv2 |
| 2e | source-freshbooks | ELv2 | manifest | FB | Read | No | 2026-11-17 | tag 0.0.76 | n/a | n/a | Connector image | ELv2 |
| 3a | singer-io/tap-quickbooks | AGPL-3.0 | Python | QBO | Read | No | 2026-06-12 | tag v2.5.0 | 19 | 15 | Library/CLI | AGPL |
| 3b | singer-io/tap-xero | AGPL-3.0 | Python | Xero | Read | No | 2026-07-27 | tag v2.6.0 | 22 | 19 | Library/CLI | AGPL |
| 3c | hotgluexyz/tap-quickbooks | AGPL-3.0 | Python | QBO | Read | No | 2026-12-10 | v1.6.51 2026-11-04 | 5 | 9 | Library/CLI | AGPL |
| 3d | hotgluexyz/tap-netsuite | AGPL-3.0 | Python | NS | Read | No | 2026-10-20 | v1.5.20 2023-05-29 | 14 | 11 | Library/CLI | AGPL |
| 3e | hotgluexyz/tap-xero | AGPL-3.0 | Python | Xero | Read | No | 2026-10-06 | v2.3.5 2026-06-29 | 0 | 5 | Library/CLI | AGPL |
| 4 | Meltano | MIT | Python | none (runner) | n/a | n/a | 2026-12-12 | v4.4.1 2026-10-07 | 2695 | 170 | Platform/CLI | none |
| 5 | Panora | AGPL-3.0 | TS | QBO, FB, Sage (path match); others not found | R/W (not verified) | Yes (accounting vertical; objects not verified) | 2025-10-14 | 2024-07-27 | 1033 | 66 | Platform (server), archived, sunset | AGPL; abandoned |
| 6 | Corsair | Apache-2.0 | TS | all six plugin names on npm | not verified | Same call syntax; per-vendor schemas | 2026-12-12 | none (npm 0.1.0) | 15578 | 366 | Platform + npm plugins | none found |
| 7 | Apideck node-sdk | NOASSERTION | TS | hosted service | R/W | Yes, but hosted proprietary | 2025-05-30 push | 3.1.1 2023-12-11 | 11 | 6 | Library for hosted API; archived | Needs paid hosted service |
| 8 | Unified.to | no OSS repo found | - | - | - | - | - | - | - | - | - | - |
| 9 | xero-node | MIT | TS | Xero | R/W | No | 2026-12-03 | 21.0.0 2026-12-03 | 265 | 53 | Library | none |
| 10a | oauth-jsclient (Intuit) | Apache-2.0 | JS | QBO auth only | n/a | No | 2026-07-15 push | 4.2.5 2026-07-15 | 148 | 21 | Library | none |
| 10b | node-quickbooks | ISC (package.json) | JS | QBO | R/W | No | 2026-03-29 | npm 2.0.50 | 369 | 42 | Library | none |
| 10c | quickbooks-node-promise | ISC | TS | QBO | not verified | No | 2026-07-13 | npm 3.3.15 | 12 | 5 | Library | none |
| 10d | Nytely quickbooks-api | MIT | TS | QBO | not verified | No | 2026-11-30 | npm 0.13.0 | 10 | 4 | Library | none |
| 10e | apigrate/quickbooks | Apache-2.0 | JS | QBO | not verified | No | 2026-03-03 | v4.3 2023-07-12 | 21 | 3 | Library | none |
| 11 | netsuite-api-client | MIT | TS | NS | not verified | No | 2026-09-22 | v1.1.1 2026-09-22 | 18 | 9 | Library | none |
| 12a | intacct-sdk-js | Apache-2.0 | TS | Intacct | not verified | No | 2026-03-30 | v2.2.1 2022-09-19 | 31 | 35 | Library | none |
| 12b | sageintacct-sdk-py | MIT | Python | Intacct | not verified | No | 2026-10-14 | 1.28.1 2026-04-20 | 32 | 2 | Library | none |
| 13 | freshbooks-nodejs-sdk | MIT | TS | FB | not verified | No | 2026-12-08 | @freshbooks/api 4.1.0 2024-09-11 | 12 | 34 | Library | none |
| 14 | erp-mafia/unified-accounting-api | MIT | TS | none of the six (Swedish systems) | R/W not verified | Yes (7 object types) | 2026-08-03 | none | 15 | 0 | Server + SDK | none |
