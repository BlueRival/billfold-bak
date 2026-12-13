# Architecture

## 1. Packages and folders

Core is the npm package `billfold`, with `package.json` at the root of the repo. Each connector is its own npm package,
`@billfold/<id>`, in `connectors/<id>/`, an npm workspace of the root. A host installs core and only the connectors it
uses.

| Import | Folder | Contents |
|---|---|---|
| `billfold` | `src` | Unified model (schemas and types), runtime (registry, connections, auth coordination, HTTP, limits, retries, pagination), computed reports, `MemoryStore`. |
| `billfold/connector` | `src/contract` | The connector contract, for people who write connectors. |
| `billfold/testkit` | `src/testkit` | Mock fetch, fake clock, fixture loader, and the connector contract suite, so third parties can build and verify their own connectors. |
| `@billfold/quickbooks-online` | `connectors/quickbooks-online` | Connector for QuickBooks Online. |
| `@billfold/xero` | `connectors/xero` | Connector for Xero. |
| `@billfold/sage-intacct` | `connectors/sage-intacct` | Connector for Sage Intacct (REST API). |
| `@billfold/zoho-books` | `connectors/zoho-books` | Connector for Zoho Books. |
| `@billfold/freshbooks` | `connectors/freshbooks` | Connector for FreshBooks. |
| `@billfold/netsuite` | `connectors/netsuite` | Connector for Oracle NetSuite (REST web services and SuiteQL). |

The only runtime dependency of core is `zod`. A connector has `zod` as a dependency and `billfold` as a peer
dependency, so a host has one copy of core. Core never imports a connector or the testkit. Connectors import core only
through its two entry points, and never import each other. Lint enforces both.

`test/consumer/` holds small files that import the built package by its name, with `import` and with `require`. They
test the packaging.

## 2. Layers inside core

Lower layers never import higher ones.

1. `model/`: zod schemas and inferred types of the unified model, primitives (ids, money, decimals, dates), the
   error model, the result type. No I/O. Pure.
2. `contract/`: the connector interface, manifest schema, auth interfaces, request and response types connectors
   use. Types and schemas only.
3. `runtime/`: HTTP client, retry policy, limiter, clock, ids, logger, store interface and `MemoryStore`, grant
   refresh coordination, registry, connection facade, pagination.
4. `reports/`: pure functions that compute financial statements from unified data.
5. `index.ts`: the public API. `createBillfold()` and the exported types and schemas.

## 3. Runtime objects

### 3.1 Billfold instance

```ts
const billfold = createBillfold({
  connectors: [quickbooksOnline({ clientId, clientSecret, environment: 'sandbox' }), xero({ clientId, clientSecret })],
  store,                 // BillfoldStore, implemented by the host over its database
  fetch,                 // optional; defaults to globalThis.fetch
  clock,                 // optional; defaults to the system clock
  limiter,               // optional; defaults to the in-memory limiter
  logger,                // optional; defaults to no-op
  hooks,                 // optional; onGrantStatusChange, onRequest
});
```

- `createBillfold` validates its options with zod and throws `BillfoldUsageError` on invalid options or two connectors
  with the same id. That is the only place construction can throw.
- App credentials (client id, client secret, keys) are passed to each connector factory by the host. Billfold never
  stores them and never logs them.

### 3.2 Grant and connection

Two records, because some vendors issue one token per company and others one token per user that reaches several
companies.

- A grant is one set of credentials from one authorization: access token, refresh token, expiry times. Refresh
  happens per grant.
- A connection is one accounting company (tenant) reached through one grant. A host addresses all data calls by
  connection id.
- Xero, Zoho Books and FreshBooks issue one token per user that reaches several companies, so one grant can carry
  several connections. QuickBooks Online, Sage Intacct and NetSuite issue one token per company: one grant, one
  connection. The manifest declares which (`tenancy: 'many_per_grant' | 'one_per_grant'`).
- Connection ids are chosen by the host (for example, its own customer id plus the system). Grant ids are created
  by core.

### 3.3 Store

The host owns persistence. Core defines the interface and ships `MemoryStore` for tests and examples.

```ts
interface BillfoldStore {
  getGrant(grantId: GrantId): Promise<GrantRecord | undefined>;
  // expectedVersion null means "must not exist yet". Returns 'conflict' when the stored version differs.
  putGrant(record: GrantRecord, expectedVersion: number | null): Promise<'ok' | 'conflict'>;
  deleteGrant(grantId: GrantId): Promise<void>;
  getConnection(connectionId: ConnectionId): Promise<ConnectionRecord | undefined>;
  putConnection(record: ConnectionRecord): Promise<void>;
  deleteConnection(connectionId: ConnectionId): Promise<void>;
  listConnectionsByGrant(grantId: GrantId): Promise<readonly ConnectionRecord[]>;
}
```

- `GrantRecord` and `ConnectionRecord` are zod schemas in `model/`. Core validates every record it reads from the
  store, since the store is host code.
- Credentials are secrets. The docs tell hosts to encrypt them at rest. Core never logs them; the logger interface
  takes only string, number and boolean fields, and core never passes a credential into it.

### 3.4 Token refresh coordination

Several vendors rotate refresh tokens: the old one dies when a new one is issued (QuickBooks Online every 24 hours,
FreshBooks on every refresh, NetSuite public clients). If two processes refresh the same grant at once, one of them
can destroy the other's token and the grant is lost. Core prevents that with a lease in the grant record, claimed
by compare-and-set.

Algorithm, per call that needs an access token:

1. Read the grant. If the access token is valid for more than the skew (default 120 s), use it.
2. Within one process, at most one refresh per grant runs at a time; other callers await the same promise.
3. If another holder's lease is present and not expired, wait for the grant's version to change, re-reading the
   store with backoff, then go to 1. The version change is the signal; lease expiry exists only to recover from a
   crashed holder.
4. Claim the lease: write the record with `refreshLease { holder, expiresAt }` at version + 1, expecting the version
   read. On conflict, go to 1.
5. Call the connector's `refresh`.
6. On success, write the new credentials and clear the lease at version + 2, expecting version + 1.
7. On a definitive failure (the vendor says the grant is invalid), write status `reauthorization_required`, clear
   the lease, fire `onGrantStatusChange`, and return error `auth_required`.
8. On a transient failure, clear the lease and return a retryable error.

Invariants, enforced when options are validated:

- The refresh HTTP timeout is shorter than half the lease duration (defaults: timeout 20 s, lease 60 s), so a live
  holder never loses its lease mid-refresh.
- The lease holder id is unique per process and per call (random id from the injected id source).

### 3.5 Auth flow (host view)

```ts
const start = await billfold.auth.start({ connectorId: 'xero', redirectUri, state, scopes });
// start.value: { authorizationUrl, pkceVerifier? }. The host keeps state and pkceVerifier with the user's session.
const done = await billfold.auth.finish({ connectorId: 'xero', redirectUri, callbackParams, pkceVerifier });
// done.value: { grantId, tenants: readonly TenantSummary[] }. Core has stored the grant.
await billfold.connections.create({ connectionId, grantId, tenantId: done.value.tenants[0].tenantId });
await billfold.connections.remove(connectionId);   // removes the connection; revokes the grant when it was the last
```

- `state` is created and checked by the host. Core passes it through and never decides CSRF policy.
- Scopes default to what the connector needs for the unified operations it supports. The host may narrow them.
- Supported grant types are declared in the connector manifest. Version 1 implements authorization code (with PKCE
  where the vendor supports it). Client credentials (Sage Intacct) and JWT bearer (NetSuite machine to machine)
  come later (roadmap).

### 3.6 Connection facade (host view)

```ts
const conn = billfold.connection(connectionId);
const page = await conn.invoices.list({ modifiedSince, pageSize: 100 });
for await (const invoice of conn.invoices.all({ modifiedSince })) { /* ... */ }
const created = await conn.invoices.create(newInvoice);
const caps = await conn.capabilities();
const pl = await conn.reports.profitAndLoss({ from: '2026-01-01', to: '2026-06-30', basis: 'accrual' });
```

- Every object type has the same operation set: `list`, `all` (async iterator over every page), `get`, `create`,
  `update`, `void`, `delete`, `listDeleted`. An operation the connector does not support returns error
  `unsupported`; `capabilities()` says beforehand which ones exist.
- Every call validates its input with the unified write schema before anything goes out, so plain JavaScript callers
  get the same protection as TypeScript callers. Invalid input returns `validation_failed` with paths.
- Every value a connector returns is validated against the unified read schema before the host sees it. A failure
  returns `vendor_response_invalid` naming the connector, object and path. That is a connector bug or a vendor
  change, and it is logged at error level.

## 4. HTTP, retries, limits

### 4.1 Who does what

- The connector builds each vendor request (method, URL, headers, body) and interprets each vendor response: it
  supplies a `classify(response)` function that returns ok, retryable (with a delay if the vendor gave one), or a
  unified error. The vendor's language stays in the connector.
- Core sends the request: adds the bearer token, applies the limiter, the timeout and the abort signal, retries
  what `classify` marks retryable under core's policy, records `onRequest` metrics, and turns network failures into
  `unavailable` or `timeout`.

### 4.2 Retry policy (core)

- Up to 4 attempts. Delay: exponential from 500 ms, capped at 30 s, full jitter (random source injected).
- A vendor delay (`Retry-After` or equivalent) wins over the computed delay. If it is longer than 120 s, core does not
  sleep; it returns `rate_limited` or `quota_exhausted` with `retryAfterMs`, and the host decides.
- Requests are retried only when the connector marks them safe: reads always; writes only when the connector sent
  an idempotency key the vendor honors.
- An `401` on a request triggers one forced refresh of the grant and one retry of the request, through the
  coordination in 3.4.

### 4.3 Limiter

- Connectors declare limit rules in their manifest: `{ scope: 'tenant' | 'grant' | 'app', kind: 'rate', limit,
  windowMs }` or `{ scope, kind: 'concurrency', limit }`. Daily quotas are declared for documentation and are not
  enforced by waiting; the vendor's quota response maps to `quota_exhausted`.
- The default limiter is in memory: a sliding window per rate rule and a semaphore per concurrency rule, keyed by
  connector, scope and scope id.
- The limiter is an interface. A host running many processes can supply a shared one (for example backed by its
  database or cache).
- The host can override a connection's limits (`limitsOverride` on the connection record), because some vendors'
  limits depend on the customer's plan (Sage Intacct tiers, NetSuite licenses).
- A request waiting for the limiter respects its abort signal and its timeout.

### 4.4 Clock, ids, randomness

The clock (`now`, `sleep(ms, signal)`), the id source and the random source are injected. Tests use the fake clock
from the testkit and never wait in real time.

## 5. Pagination and sync

- A connector's `list` returns `{ items, nextCursor? }`. The cursor is an opaque string the connector encodes (page
  number, offset, vendor token).
- Core's `all()` loops until there is no cursor. A cursor that repeats, or more pages than `maxPages` (default
  10,000), ends the loop with error `internal`, so a vendor bug cannot loop forever.
- `modifiedSince` contract: the result includes every record changed at or after that instant, and may include
  older ones. A connector widens the filter to the vendor's precision (for example a whole day) rather than miss
  records. Hosts upsert by id.
- Each object's capability says whether modified-since is `reliable`, `best_effort` (vendor documents cases that do
  not update the timestamp), or `none`.
- `listDeleted({ since })` returns `{ id, deletedAt? }` records where the vendor exposes deletions. Where it does not,
  the capability is absent and hosts reconcile with a full list.

## 6. Reports

Two sources, chosen per report and per connector:

- `native`: the connector calls the vendor's report API and maps it to the unified report schema.
- `computed`: core computes the report from unified data the connector supplies (accounts, ledger lines, open
  documents, company info), with pure functions in `reports/`.

The manifest declares, per report, `native`, `computed`, or absent. The host can request `source: 'native' |
'computed' | 'auto'` (auto prefers native). Version 1 computes accrual basis only; cash basis is native only.

Computation rules:

- Trial balance: sum debits and credits per account over all ledger lines with date on or before `asOf`.
- Profit and loss: revenue and expense accounts, lines with date in `[from, to]`, grouped by account type in a fixed
  order (income, cost of sales, expense, other income, other expense).
- Balance sheet: asset, liability and equity accounts as of `asOf`, plus retained earnings (net income of all fiscal
  years before the one containing `asOf`) and current year earnings, using the company's fiscal year start.
- General ledger: per account, opening balance before `from`, lines in range, closing balance.
- Aging: from open invoices (receivables) or bills (payables) and their due dates, as of today only in version 1.
  Historical aging needs payment history and comes later.
- All computed amounts are in the company's home currency, from the ledger lines' home amounts.

Correctness check: for connectors with both native and computed reports available (QuickBooks Online and Xero
where the plan allows ledger lines), a live test compares computed and native results on the same sandbox data.

## 7. Errors

Expected outcomes return `Result<T>`:

```ts
type Result<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: BillfoldError };
```

`BillfoldError` and its codes are in `unified-model.md` section 9. Throws are reserved for:

- `BillfoldUsageError`: the caller broke a rule the types state (unknown connector id at creation, duplicate
  registration, invalid options to `createBillfold`).
- Bugs. Core catches nothing it cannot classify.

## 8. Logging and hooks

- Logger: `debug`, `info`, `warn`, `error`, each `(event: string, fields: Readonly<Record<string, string | number |
  boolean>>)`. Events are stable snake_case names (for example `grant_refresh_failed`).
- `onRequest({ connectorId, connectionId, operation, status, attempt, durationMs })` for metrics.
- `onGrantStatusChange({ grantId, connectorId, from, to })` so the host can ask its user to reconnect.
- Hooks are awaited with a timeout and their failures are logged, never propagated into the data call.

## 9. Webhooks (later milestone)

Each connector will offer `webhooks.verify(headers, rawBody, secret)` returning unified change events
(`{ connectionHint, objectType, id, change: 'created' | 'updated' | 'deleted' }`). Hosts use them as a trigger to sync
with `modifiedSince`, never as the data itself. Not in version 1.
