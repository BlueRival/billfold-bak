# Connector contract

The only interface between core and a connector. Core imports no connector; a connector imports only the
public exports of core (`billfold` and `billfold/connector`). Everything here lives in core's `contract/`
layer.

## 1. The connector interface

Every connector implements the same interface, completely. A connector package has one export, a value of type `Connector`.
It exports no options type, no function and no type of its own, because anything else would be something a host could use
on one system only.

```ts
// in @billfold/xero: the whole public surface of the package
export const xero: Connector;
```

```ts
export interface Connector {
  readonly manifest: ConnectorManifest;
  readonly configFields: readonly ConfigField[];             // what a config for this connector must hold
  // Checks the options and returns the connector ready for use. Pure; no I/O. Issues name the keys of configFields.
  configure(options: Readonly<Record<string, string>>): Result<ConfiguredConnector>;
}

export interface ConfiguredConnector {
  readonly auth: ConnectorAuth;
  readonly adapters: readonly [Adapter, ...Adapter[]];       // newest first
  // Looks at one company and says which adapter serves it and what that company cannot use of it.
  inspect(ctx: CallContext): Promise<Result<Inspection>>;
}

export interface Inspection {
  readonly adapterId: AdapterId;
  readonly capabilities: Capabilities;      // the adapter's own, or less: never more
}

// One version of the vendor's API.
export interface Adapter {
  readonly id: AdapterId;
  readonly retiresOn?: LocalDate;           // the day the vendor has said it ends this version
  readonly capabilities: AdapterCapabilities;
  readonly limits: readonly LimitRule[];
  readonly classify: Classifier;
  readonly company: CompanyHandler;
  readonly objects: ObjectHandlers;
  readonly reports: ReportHandlers;
  readonly ledger?: LedgerHandler;          // needed for any computed report except aging
}
```

- A handler that is absent is the generic way to say the vendor cannot do it. Core turns it into a missing operation in
  `Capabilities` and an `unsupported` error. A connector never adds a method, a field or a value that the interface lacks.
- The adapters' ids, capabilities and limits are the same for every config, so that `billfold.setup.systems()` can show
  them before there is a config.
- Core calls `configure` with the options that `loadConfig` returned, once per host call.

## 2. Manifest

What is true of the vendor whichever version of its API is used. Plain data, a zod schema in core.

```ts
export const ConnectorManifest = z.object({
  id: ConnectorId,
  name: z.string().min(1),                  // shown in `billfold.setup` only
  tenancy: z.enum(['one_per_grant', 'many_per_grant']),
  pkce: z.boolean(),
  refreshTokenRotation: z.enum(['every_refresh', 'periodic', 'none', 'unknown']),
}).readonly();
```

`AdapterCapabilities` is `Capabilities` (`unified-model.md` section 8) without `operations`.
Operations are derived from which handler methods exist (section 5), so the two can never disagree. A report that the
connector has no handler for, and for which core has the data, is computed by core.

## 3. Versions of a vendor's API

Vendors keep several versions of an API live at once, and move companies or endpoints between them on their own
schedule. A connector package can serve all of them at the same time. No host sees a difference, except in what
`Capabilities` says is possible.

- An adapter is one version of the vendor's API. Where a vendor versions each endpoint separately, an adapter is one
  tested set of those versions. Its id names the version (`v3-75`, `2023-09-25`).
- Each adapter has its own folder, `src/<adapter id>/`, with its own vendor schemas, mappings, `classify.ts` and
  fixtures. Two adapters share code only when it is the same fact in both. A new version starts as a new folder, and the
  adapter that customers are using is not edited to make room for it.
- `inspect` chooses the newest adapter that serves the company. Core calls it when a connection is created, when the
  host calls `connections.inspect`, when the stored adapter is no longer in the package, and when a request is
  classified `version_gone`. Core stores the answer in the connection record. At no other time does a connection change
  version, so installing a connector release with a new adapter changes nothing for a connection already linked.
- After `version_gone`, core inspects once and repeats the request once, if the request is marked `retrySafe`. If it is
  not, or if the new answer names the same adapter, the call returns `unavailable`.
- Ids are the same through every adapter of a connector. When a vendor's new version changes its ids, the new adapter
  translates, so ids a host has stored keep working. A vendor change that makes this impossible is a question for the
  owner before any code.
- Core puts the adapter's id in every cursor, and continues a list with the adapter that started it. When that adapter
  is gone, the call returns `cursor_expired`.
- `expectedVersion` from before a change of adapter may return `conflict`. The host reads the record again, as it does
  for any conflict.
- When `retiresOn` is less than 90 days away, core logs `adapter_retiring` once per connection and process.
- An adapter is removed from the package only after the vendor has ended that version.
- The version is never in a value returned to the host: not in a record, an error, a hook or `Capabilities`.

## 4. Auth## 3. Auth

```ts
export interface ConnectorAuth {
  // Start a sign-in. A vendor with a browser sign-in returns its URL. One without returns the granted credentials at once.
  begin(ctx: AuthContext, input: {
    redirectUri: string; state: string; access: 'read' | 'read_write'; pkceChallenge?: string;
  }): Promise<Result<
    | { readonly kind: 'redirect'; readonly url: string }
    | { readonly kind: 'granted'; readonly credentials: Credentials; readonly tenants: readonly Tenant[] }
  >>;

  // Exchange the callback's code for credentials and list the tenants the grant reaches. Called only after a redirect.
  exchange(ctx: AuthContext, input: {
    redirectUri: string; callbackParams: Readonly<Record<string, string>>; pkceVerifier?: string;
  }): Promise<Result<{ credentials: Credentials; tenants: readonly Tenant[] }>>;

  // Refresh. 'invalid_grant' (or the vendor's equivalent) returns error auth_required, which core treats as final.
  refresh(ctx: AuthContext, credentials: Credentials): Promise<Result<Credentials>>;

  // Tenants reachable now (a Xero user may add organisations later).
  listTenants(ctx: AuthContext, credentials: Credentials): Promise<Result<readonly Tenant[]>>;

  // Revoke at the vendor where supported. Absent means the vendor has no revoke endpoint.
  revoke?(ctx: AuthContext, credentials: Credentials): Promise<Result<void>>;
}
```

- The connector turns `access` into the vendor's scopes. Scope names never appear in the host's interface.
- Auth is one per connector, since a grant can outlive a version of the data API. When a vendor changes its sign-in, the
  connector tells old and new credentials apart by a value it keeps in `credentials.attributes`.
- PKCE verifier and challenge are generated by core (S256) when `manifest.pkce` is true.
- Vendor-specific values needed for later calls (Zoho data center domain, NetSuite account id, QuickBooks realm id)
  are stored in `credentials.attributes` or `tenant.attributes`. The connector defines and validates their shape with
  its own zod schema; core treats them as an opaque string map.
- `AuthContext` gives the connector `http` (section 7) without a bearer token, the clock, and the logger.

## 5. Object handlers

```ts
export interface ObjectHandler<R, C, U> {
  list?(ctx: CallContext, query: ListQuery): Promise<Result<Page<R>>>;
  get?(ctx: CallContext, id: RemoteId): Promise<Result<R>>;
  create?(ctx: CallContext, input: C): Promise<Result<R>>;
  update?(ctx: CallContext, id: RemoteId, changes: U, options: UpdateOptions): Promise<Result<R>>;
  void?(ctx: CallContext, id: RemoteId, options: UpdateOptions): Promise<Result<R>>;
  delete?(ctx: CallContext, id: RemoteId, options: UpdateOptions): Promise<Result<void>>;
  listDeleted?(ctx: CallContext, query: { since: Instant; cursor?: string }): Promise<Result<Page<DeletedRecord>>>;
}

// One entry per ObjectType except ledger_line, typed by the unified read, create and update types of that object.
export type ObjectHandlers = {
  readonly account?: ObjectHandler<Account, AccountCreate, AccountUpdate>;
  readonly contact?: ObjectHandler<Contact, ContactCreate, ContactUpdate>;
  readonly item?: ObjectHandler<Item, ItemCreate, ItemUpdate>;
  readonly tax_rate?: ObjectHandler<TaxRate, never, never>;
  readonly tracking_category?: ObjectHandler<TrackingCategory, never, never>;
  readonly tracking_option?: ObjectHandler<TrackingOption, never, never>;
  readonly invoice?: ObjectHandler<Invoice, InvoiceCreate, InvoiceUpdate>;
  readonly credit_note?: ObjectHandler<CreditNote, CreditNoteCreate, CreditNoteUpdate>;
  readonly payment?: ObjectHandler<Payment, PaymentCreate, never>;
  readonly bill?: ObjectHandler<Bill, BillCreate, BillUpdate>;
  readonly vendor_credit?: ObjectHandler<VendorCredit, VendorCreditCreate, VendorCreditUpdate>;
  readonly bill_payment?: ObjectHandler<BillPayment, BillPaymentCreate, never>;
  readonly journal_entry?: ObjectHandler<JournalEntry, JournalEntryCreate, JournalEntryUpdate>;
};
// Build this type as a mapped type over a single table of (ObjectType -> schemas) in core, so adding an object is one
// table entry. The table is the same one the connection facade uses.

export interface CompanyHandler { get(ctx: CallContext): Promise<Result<CompanyInfo>>; }

export interface LedgerHandler {
  list(ctx: CallContext, query: LedgerQuery): Promise<Result<Page<LedgerLine>>>;
}

export type ReportHandlers = {
  readonly [K in ReportKind]?: (ctx: CallContext, request: ReportRequestOf<K>) => Promise<Result<NativeReportOf<K>>>;
};
// NativeReportOf<K> is the amounts of the report without its layout: per column, an amount for each account (or for a
// StatementSection, when tied to no account), and the totals the vendor states. Core builds the report from it. Its
// schemas are written with the reports, in M4.
```

Rules for handlers:

- Input is already validated by core against the unified write schema. The handler maps it, sends it, maps the
  response. It does not validate unified input again.
- Vendor responses are parsed with the adapter's own zod schemas of the vendor payload (`src/<adapter id>/vendor/*.ts`),
  then mapped by pure functions (`src/<adapter id>/map/*.ts`). A parse failure returns `response_invalid`. Core logs the
  paths that failed and does not return them, since they name the vendor's fields.
- Mapping functions are pure, total and tested with fixtures. They never call I/O.
- A vendor value that has no unified equivalent is not invented. Either it maps to a documented unified value, or the
  handler returns `response_invalid` and the mapping gap becomes a spec question.
- A handler never ignores part of its input. What the vendor cannot take is `unsupported` in the adapter's `fields`,
  and core refuses it before the handler is called.
- Core validates every handler result against the unified read schema before returning it to the host.
- `update` with `expectedVersion` when the vendor supports concurrency tokens sends it; when the vendor does not, and
  `optimisticConcurrency` is false, core rejects the call with `unsupported` before calling the handler.

## 6. Call context

```ts
export interface CallContext {
  readonly connection: ConnectionRecord;
  readonly credentials: Credentials;       // fresh: core refreshed it if needed
  readonly http: HttpClient;               // adds bearer auth, limiter, retries, timeout
  readonly clock: Clock;
  readonly logger: Logger;
  readonly signal: AbortSignal;
}
```

## 7. HTTP client and response classification

```ts
export interface HttpRequest {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly query?: Readonly<Record<string, string>>;
  readonly body?: { readonly kind: 'json'; readonly value: JsonValue }
              | { readonly kind: 'form'; readonly value: Readonly<Record<string, string>> }
              | { readonly kind: 'text'; readonly value: string; readonly contentType: string };
  readonly operation: string;              // "invoice.list", used in logs, metrics and errors
  readonly retrySafe: boolean;             // true for reads, and for writes with a vendor-honored idempotency key
  readonly auth?: 'bearer' | 'none' | { readonly kind: 'basic'; readonly user: string; readonly password: string };
  readonly timeoutMs?: number;
}

export interface HttpResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;   // lower-case names
  readonly bodyText: string;
}

export type Classification =
  | { readonly kind: 'ok' }
  | { readonly kind: 'retry'; readonly afterMs?: number; readonly reason: ErrorCode }
  | { readonly kind: 'version_gone' }      // the vendor has ended this version of its API; see section 3
  | { readonly kind: 'error'; readonly code: ErrorCode; readonly reason?: RejectionReason;
      readonly paths?: readonly string[];   // unified field paths, never the vendor's
      readonly retryAfterMs?: number;
      readonly vendorCode?: string };       // logged by core, never returned to the host

export interface HttpClient {
  // Sends, applies core policy, classifies with `classify`. On 'ok' parses the body as JSON and returns it through
  // the schema. This is the single trust boundary where unknown data becomes typed.
  json<T>(request: HttpRequest, schema: z.ZodType<T>, classify: Classifier): Promise<Result<{ value: T; response: HttpResponse }>>;
  text(request: HttpRequest, classify: Classifier): Promise<Result<HttpResponse>>;
}
export type Classifier = (response: HttpResponse) => Classification;
```

- `JsonValue` is a JSON value type defined in core without recursion in its declaration where TypeScript allows it;
  if a self-referencing type alias is unavoidable for JSON, it is the one documented exception, limited to `JsonValue`,
  and no function traverses it recursively.
- Each adapter has one `classify.ts` that knows the vendor's error shapes. Status codes alone are not enough for
  several vendors (QuickBooks returns faults with 400; Xero returns validation errors in 400 with an element list;
  Zoho returns a `code` field with 200 or 4xx). Classification reads the body when needed.
- Core handles: network errors, aborts, timeouts, the 401 refresh-and-retry, and retries per the policy.

## 8. Pagination helpers

Core exports helpers connectors use to encode cursors, so every connector's cursor is opaque and versioned the same
way: `encodeCursor({ v: 1, ...fields })` produces a base64url JSON string; `decodeCursor(cursor, schema)` returns a
Result. Core wraps it with the connector's and the adapter's id. A cursor from another connector returns
`validation_failed`; one whose adapter is gone, or that the adapter can no longer read, returns `cursor_expired`.

## 9. Registration checks

At `createBillfold`, core checks every connector and throws `BillfoldUsageError` when:

- the manifest or a config field fails its schema, or two connectors share an id;
- two config fields of one connector share a key, or a `choice` field has no choices;
- two adapters of one connector share an id;
- an object has handlers but no entry in an adapter's `capabilities.objects`, or the reverse;
- the `fields` of an object miss a field of the unified type, or name one it does not have;
- a report is declared with neither a handler nor the data core needs to compute it (ledger handler and account list for
  statements; invoice or bill list for aging);
- `optimisticConcurrency` is true for an object with no `update`.

## 10. Testkit suites

A connector ships only when it passes both suites, for every adapter. The first is given the connector's options and
fixtures; the second knows nothing about it.

### 10.1 Connector contract suite

`billfold/testkit` exports `runConnectorContract({ connector, options, fixtures })`. A connector's test file calls it once. It
runs, for each adapter and each declared operation, against the mock fetch:

1. A success response from fixtures maps to a value that passes the unified read schema.
2. Every error fixture classifies to its expected error code and retryability.
3. A list with two pages walks both pages and stops; a repeated cursor ends with `internal`.
4. A write sends a request whose body matches the recorded expected request fixture.
5. A `401` triggers exactly one refresh and one retry.
6. Every field declared writable changes the request when its value changes, and every field declared readable is filled
   by at least one fixture. No fixture fills a field declared unreadable.
7. Outside `billfold.setup`, the connector's id and name, adapter ids, vendor codes and the text of error fixtures appear nowhere in what the host is given.
8. Adapters given fixtures of the same record return the same id for it.
9. A rate-limit response with a delay is retried after exactly that delay on the fake clock (no real waiting).
10. `configure` accepts the options, and refuses them with the right key in `issues` when a required one is missing, a
    choice is not in the list, or a key is unknown.
11. The package exports the connector and nothing else.

Fixture layout per connector: `test/fixtures/<adapter id>/<object>/<case>.json` with
`{ source: "<vendor doc URL or 'sandbox YYYY-MM-DD'>", request?: {...}, response: { status, headers, body } }`. Every
fixture names its source. Sandbox fixtures are scrubbed (see AGENTS.md).

### 10.2 Client suite

`billfold/testkit` exports `runClientSuite({ open })`. `open()` returns an owner's object and a connection id, and that is
all the suite gets. It is one client, written only against the unified interface, and it runs unchanged against every
connector and every adapter. It has no option that says which one it is running on, and no connector may add a case to it or
skip one.

It reads `capabilities()` and then:

1. Uses everything that is listed: each operation, writable field, value, create mode and report. Each call works, and what
   was written is what is read back.
2. Tries what is not listed. Each call returns `unsupported` with the right paths, and no request is sent.
3. Causes each error a client can cause (an unknown id, a stale version, invalid input) and checks the code.

It runs in two ways with the same code. In `npm test`, the mock fetch replays exchanges recorded from a sandbox, kept in
`test/fixtures/<adapter id>/client/`. In `npm run test:live`, it runs against the sandbox itself. The suite uses the same
input on every run, so a recording stays valid until the suite or the adapter changes.

The swap test runs in core with the testkit's two fake connectors: one client, one connection, and its config changed
to the other connector between two runs, with `reconnect` in the client's own code.
