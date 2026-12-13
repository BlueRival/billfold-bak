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
| `@billfold/quickbooks` | `connectors/quickbooks` | Connector for QuickBooks Online. |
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
  connectors: [quickbooks, xero, netsuite],   // installed code; holds no credentials
  store,                 // BillfoldStore, implemented by the host over its database
  loadConfig,            // (configId, ownerId) => Promise<ConnectionConfig | undefined>, implemented by the host
  fetch,                 // optional; defaults to globalThis.fetch
  clock,                 // optional; defaults to the system clock
  limiter,               // optional; defaults to the in-memory limiter
  logger,                // optional; defaults to no-op
  hooks,                 // optional; onConnectionStatusChange, onRequest
});

// Data, owned by the host. options belong to the connector; limits replace the connector's own limit rules.
type ConnectionConfig = { connector: string; options: Readonly<Record<string, string>>; limits?: readonly LimitRule[] };
```

- `createBillfold` validates its options with zod and checks every connector. It throws `BillfoldUsageError` when
  something is wrong. That is the only place construction can throw.
- A config is data. The host can add, change or remove one while the process runs. Many connections can share one config
  (the host's own app at a vendor), and one connection can have its own (a customer's own credentials).
- The host stores configs, secrets included, and is told to encrypt them. Core calls `loadConfig` once for each host call
  that needs it, never keeps the result after that call, and never logs or stores it. `ownerId` lets the host refuse a
  config that belongs to another owner.
- `loadConfig` returning `undefined`, or a config the connector refuses, gives `config_invalid`. If it throws, the call
  returns `unavailable` and the failure is logged.

#### Setup

```ts
billfold.setup.systems();                        // readonly SystemSetup[]
billfold.setup.check({ connector, options });    // Result<ConnectionConfig>; issues name the fields that are wrong
```

`SystemSetup` is `{ connector, name, fields, capabilities }` (`unified-model.md` section 11). `fields` describes the options
in generic terms, so one form in the host serves every connector. `capabilities` shows the connector at its best, before
any company is linked. `setup` is the config side of the interface, and the only part that names systems.

### 3.2 Owners, connections and grants

- An owner is one customer of the host, named by an `ownerId` the host chooses. `billfold.forOwner(ownerId)` returns an
  object that reaches only that owner's connections. A connection id of another owner returns `not_found`.
- A connection is one accounting company, used through one config. An owner can have any number, on any mix of systems.
  Core creates its id. The host gives it a `label` for people to read.
- A grant is one set of credentials from one sign-in: access token, refresh token, expiry times. Refresh happens per
  grant. Grants are internal: the host sees them only as opaque records in its store.

Grants are separate from connections because some vendors issue one token per company and others one token per user that
reaches several companies. Xero, Zoho Books and FreshBooks do the second, so one grant can carry several connections.
QuickBooks Online, Sage Intacct and NetSuite do the first: one grant, one connection. The manifest declares which
(`tenancy: 'many_per_grant' | 'one_per_grant'`).

### 3.3 Store

The host owns persistence. Core defines the interface and ships `MemoryStore` for tests and examples.

```ts
interface BillfoldStore {
  getGrant(grantId: GrantId): Promise<StoredGrant | undefined>;
  // expectedVersion null means "must not exist yet". Returns 'conflict' when the stored version differs.
  putGrant(record: StoredGrant, expectedVersion: number | null): Promise<'ok' | 'conflict'>;
  deleteGrant(grantId: GrantId): Promise<void>;
  getConnection(connectionId: ConnectionId): Promise<StoredConnection | undefined>;
  putConnection(record: StoredConnection): Promise<void>;
  deleteConnection(connectionId: ConnectionId): Promise<void>;
  listGrantsByOwner(ownerId: OwnerId): Promise<readonly StoredGrant[]>;
  listConnectionsByOwner(ownerId: OwnerId): Promise<readonly StoredConnection[]>;
  listConnectionsByGrant(grantId: GrantId): Promise<readonly StoredConnection[]>;
}
type StoredGrant = {
  readonly grantId: GrantId; readonly ownerId: OwnerId; readonly version: number; readonly payload: string;
};
type StoredConnection = {
  readonly connectionId: ConnectionId; readonly ownerId: OwnerId; readonly grantId: GrantId; readonly payload: string;
};
```

- `payload` is text that only core reads. It holds the `GrantRecord` or `ConnectionRecord` of `unified-model.md` section
  11, with a number for its own layout so that a later release can read what an earlier one wrote. Hosts store it and
  hand it back unchanged.
- Core validates every payload it reads from the store, since the store is host code.
- Credentials are secrets. They are inside the grant's `payload`, and the docs tell hosts to encrypt that column at
  rest. Core never logs them; the logger interface takes only string, number and boolean fields, and core never passes a credential into it.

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
   the lease, fire `onConnectionStatusChange` for each connection of the grant, and return error `auth_required`.
8. On a transient failure, clear the lease and return a retryable error.

Invariants, enforced when options are validated:

- The refresh HTTP timeout is shorter than half the lease duration (defaults: timeout 20 s, lease 60 s), so a live
  holder never loses its lease mid-refresh.
- The lease holder id is unique per process and per call (random id from the injected id source).

### 3.5 Linking a company (host view)

```ts
const books = billfold.forOwner(ownerId);

let step = await books.connect({ configId, label, access: 'read_write', redirectUri, state });
step = await books.continue({ session, callbackParams });   // the user came back from sign-in
step = await books.continue({ session, companyId });        // the user chose a company

await books.reconnect(connectionId, { redirectUri, state });             // sign in again
await books.reconnect(connectionId, { configId, redirectUri, state });   // move the connection to another config
await books.connections.list();                  // readonly ConnectionSummary[]
await books.connections.inspect(connectionId);   // looks again at what this company can do; Result<Capabilities>
await books.connections.remove(connectionId);    // removes it; revokes the grant when it was the last one on it
```

`connect`, `continue` and `reconnect` return `Result<LinkStep>`:

```ts
type LinkStep =
  | { readonly next: 'redirect'; readonly url: string; readonly session: string }
  | { readonly next: 'choose_company'; readonly companies: readonly CompanyChoice[]; readonly session: string }
  | { readonly next: 'connected'; readonly connectionId: ConnectionId; readonly companyChanged: boolean };
```

- The host does what `next` says until it is `connected`. Any step can be missing: a system without a browser sign-in never
  returns `redirect`, and a sign-in that reaches one company never returns `choose_company`.
- `session` is opaque text. The host keeps it on its server with the signed-in user's session. It is valid for one hour and
  only for the owner it was made for; otherwise `continue` returns `validation_failed`.
- After `connected`, the host can call `continue` again with the last `choose_company` session and another company. That
  makes another connection on the same sign-in.
- `state` is created and checked by the host. Core passes it through and never decides CSRF policy.
- `access` is `read` or `read_write`. The connector asks the vendor for the matching permissions, and `capabilities()`
  leaves out what the access does not allow.
- `reconnect` picks the same company by itself when the new sign-in reaches it, and otherwise returns `choose_company`.
  `companyChanged` is true when the connection now points at another company. It is always false after `connect`.
- A sign-in that reaches no company returns `not_found`.
- A sign-in the user gives up halfway can leave a grant with no connection. `connect` first revokes and deletes the owner's
  grants that have no connection and are more than a day old.

### 3.6 Connection facade (host view)

```ts
const conn = billfold.forOwner(ownerId).connection(connectionId);
const page = await conn.invoices.list({ modifiedSince, pageSize: 100 });
for await (const invoice of conn.invoices.all({ modifiedSince })) { /* invoice is a Result<Invoice> */ }
const created = await conn.invoices.create(newInvoice);
const caps = await conn.capabilities();
const pl = await conn.reports.profitAndLoss({ from: '2026-01-01', to: '2026-06-30', basis: 'accrual' });
```

- Every object type has the same operation set: `list`, `all` (async iterator over every page), `get`, `create`,
  `update`, `void`, `delete`, `listDeleted`. `capabilities()` says beforehand what this
  connection can do, down to the field, and anything outside it returns `unsupported` (`unified-model.md` section 8).
- `all` yields a `Result` for each record. An error is the last thing it yields.
- Every call validates its input with the unified write schema before anything goes out, so plain JavaScript callers
  get the same protection as TypeScript callers. Invalid input returns `validation_failed` with paths.
- Every value a connector returns is validated against the unified read schema before the host sees it. A failure
  returns `response_invalid`. That is a connector bug or a vendor change, and it is logged at error level with the
  path.

### 3.7 The host never knows which connector it has

The measure of success: for any correctly written host, the config behind a connection can be swapped for one of any other
connector, at any time, and the host works fully with whatever part of the interface the new system supports, with no
change to its code.

- Only a config names a connector. Its options may be unique to that connector.
- Outside `billfold.setup`, nothing a host receives says which connector it has: not a record, an error, a hook, a link
  step or `Capabilities`. Ids are opaque. A test proves it per connector (`connector-contract.md` section 10).
- What a system cannot do is a value in `Capabilities` and an `unsupported` error, in accounting terms.
- A host that needs to know which connector it has, in order to work, has found a defect in Billfold.

A swap changes no code, but a customer's books in the new system are another company, with their own sign-in and their own
ids. When the config of a connection names another connector than the one that made its grant, every call on it returns
`auth_required`, and nothing is sent. The host does what it does for any `auth_required`: it calls `reconnect` and follows
the steps. When the last step says `companyChanged: true`, the host drops the record ids it stored for that connection and
reads the records again.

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

- Each adapter declares its limit rules: `{ scope: 'tenant' | 'grant' | 'app', kind: 'rate', limit,
  windowMs }` or `{ scope, kind: 'concurrency', limit }`. Daily quotas are declared for documentation and are not
  enforced by waiting; the vendor's quota response maps to `quota_exhausted`.
- The default limiter is in memory: a sliding window per rate rule and a semaphore per concurrency rule, keyed by
  connector, scope and scope id. The id of an `app` scope is the config id.
- The limiter is an interface. A host running many processes can supply a shared one (for example backed by its
  database or cache).
- A config can carry its own limit rules, because some vendors' limits depend on the customer's plan (Sage Intacct tiers,
  NetSuite licenses). The host passes values it was given and never works them out from the system.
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

- `native`: the connector calls the vendor's report API and returns amounts per account. Core lays the report out.
- `computed`: core computes the report from unified data the connector supplies (accounts, ledger lines, open
  documents, company info), with pure functions in `reports/`.

Core uses the native source when the adapter has a handler for the report and the basis, and computes otherwise. The
host does not choose and is not told: the report has the same layout and rules either way. Version 1 computes accrual
basis only, so cash basis is in `capabilities()` only where it is native.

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

- `BillfoldUsageError`: the caller broke a rule the types state (invalid
  options to `createBillfold`).
- Bugs. Core catches nothing it cannot classify.

## 8. Logging and hooks

- Logger: `debug`, `info`, `warn`, `error`, each `(event: string, fields: Readonly<Record<string, string | number |
  boolean>>)`. Events are stable snake_case names (for example `grant_refresh_failed`).
- `onRequest({ ownerId, configId, connectionId, operation, outcome, attempt, durationMs })` for metrics. `outcome` is `ok` or
  an error code.
- The log is the one place for a vendor's own facts, for a person who has to find a fault: the HTTP status, the vendor's
  error code, the connector id and the adapter id, at `debug`. The vendor's message text is not logged, since it can repeat customer data.
  Nothing in the log is part of the interface, and the docs say not to build on it.
- `onConnectionStatusChange({ ownerId, connectionId, from, to })` so the host can ask its user to reconnect.
- Hooks are awaited with a timeout and their failures are logged, never propagated into the data call.

## 9. Webhooks (later milestone)

Each connector will offer `webhooks.verify(headers, rawBody, secret)` returning unified change events
(`{ connectionHint, objectType, id, change: 'created' | 'updated' | 'deleted' }`). Hosts use them as a trigger to sync
with `modifiedSince`, never as the data itself. Not in version 1.
