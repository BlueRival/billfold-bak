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
  readonly reports?: ReportHandlers;
  readonly ledger?: LedgerHandler;          // needed for any computed report except aging
}
```

- A handler that is absent is the generic way to say the vendor cannot do it. Core turns it into a missing operation in
  `Capabilities` and an `unsupported` error. A connector never adds a method, a field or a value that the interface lacks.
- A host passes the connector to `connect` and the sign-in functions, and may read `configFields` and `manifest.name` to
  build a settings form. Core calls everything else.
- Core calls `configure` once for each `connect` and each sign-in function.

## 2. Manifest

What is true of the vendor whichever version of its API is used. Plain data, a zod schema in core.

```ts
export const ConnectorManifest = z.object({
  id: ConnectorId,
  name: z.string().min(1),                  // for a host's settings form: "QuickBooks Online"
  pkce: z.boolean(),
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
- `inspect` chooses the newest adapter that serves the company. Core calls it in `connect`, and when a request is
  classified `version_gone`. The handle keeps the answer in memory. Nothing about it is saved, so a new handle can get a
  newer adapter after a connector release. That is safe because ids are the same through every adapter.
- After `version_gone`, core inspects once and repeats the request once, if the request is marked `retrySafe`. If it is
  not, or if the new answer names the same adapter, the call returns `unavailable`.
- Ids are the same through every adapter of a connector. When a vendor's new version changes its ids, the new adapter
  translates, so ids a host has stored keep working. A vendor change that makes this impossible is a question for the
  owner before any code.
- Core puts the adapter's id in every cursor, and continues a list with the adapter that started it. When that adapter
  is gone, the call returns `cursor_expired`.
- `expectedVersion` from before a change of adapter may return `conflict`. The host reads the record again, as it does
  for any conflict.
- When `retiresOn` is less than 90 days away, core logs `adapter_retiring` once per handle.
- An adapter is removed from the package only after the vendor has ended that version.
- The version is never in a value returned to the host: not in a record, an error, an `onRequest` event or `Capabilities`.

## 4. Auth

```ts
export interface ConnectorAuth {
  // Reads the responses of the vendor's sign-in service: the default classifier of every request made in an
  // AuthContext (exchange, refresh, revoke).
  readonly classify: Classifier;

  // Build the address of the vendor's sign-in page. Pure; no I/O.
  signInUrl(input: {
    redirectUri: string; state: string; access: 'read' | 'read_write'; pkceChallenge?: string;
  }): string;

  // Exchange the callback's code for credentials and list the tenants the sign-in reaches.
  exchange(ctx: AuthContext, input: {
    redirectUri: string; callbackParams: Readonly<Record<string, string>>; pkceVerifier?: string;
  }): Promise<Result<{ credentials: Credentials; tenants: readonly Tenant[] }>>;

  // Refresh. 'invalid_grant' (or the vendor's equivalent) returns error auth_required, which core treats as final.
  refresh(ctx: AuthContext, credentials: Credentials): Promise<Result<Credentials>>;

  // End the sign-in at the vendor. Absent means the vendor has no way to do that.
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
// table entry. The table is the same one the connection handle uses.

export interface CompanyHandler { get(ctx: CallContext): Promise<Result<CompanyInfo>>; }

export interface LedgerHandler {
  list(ctx: CallContext, query: LedgerQuery): Promise<Result<Page<LedgerLine>>>;
}

export type NativeReportKind =
  'trial_balance' | 'profit_and_loss' | 'balance_sheet' | 'aged_receivables' | 'aged_payables';

export interface InFiscalYear {
  readonly fiscalYearStart: LocalDate;
}

export interface NativeRequests {
  readonly trial_balance: ReportRequestOf<'trial_balance'> & InFiscalYear;
  readonly profit_and_loss: ReportRequestOf<'profit_and_loss'>;
  readonly balance_sheet: ReportRequestOf<'balance_sheet'> & InFiscalYear;
  readonly aged_receivables: ReportRequestOf<'aged_receivables'>;
  readonly aged_payables: ReportRequestOf<'aged_payables'>;
}

export type ReportHandlers = {
  readonly [K in NativeReportKind]?: (ctx: CallContext, request: NativeRequests[K]) => Promise<Result<NativeReportOf<K>>>;
};
// fiscalYearStart is the first day of the fiscal year that holds asOf. Core works it out from the company's fiscal year
// start, the same way it does for a computed balance sheet, so a handler never works out a fiscal year itself. A
// vendor that closes each fiscal year into retained earnings needs it to undo that close.
// NativeReportOf<K> is the report without its layout (src/contract/native-reports.ts):
// - trial_balance and profit_and_loss: { balances: { accountId, balance }[] }.
// - balance_sheet: the same, plus retainedEarnings (net income of every fiscal year before the one containing asOf)
//   and currentYearEarnings (net income from the start of that fiscal year to asOf).
// A balance is in home currency minor units, positive for a debit. The two earnings are positive for a profit. Each
// account appears at most once and is an account of the chart. Totals the vendor states are not passed: core adds up
// the balances, so the totals always match the rows. An account the vendor leaves out has no balance.
// - aged_receivables and aged_payables: { contacts: { contactId, amounts }[] }, what each contact owes or is owed on
//   asOf, with one amount per default bucket (not yet due, 1-30, 31-60, 61-90 and over 90 days past due), in home
//   currency minor units. Each contact appears at most once and is a contact of the contact list; core names the rows
//   from it and leaves out a contact whose amounts are all zero. A vendor whose buckets differ from the default ones
//   has no handler: the handler refuses an answer whose buckets it does not recognise with `response_invalid`.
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
- Exception: a record whose kind has no unified equivalent (for example an account type or an item type that the
  unified model lacks, and that never posts to the ledger) is left out of lists, and `get` of it returns `not_found`.
  A list counts it when it decides whether a page was full. A write whose answer is such a record returns
  `response_invalid`. Each connector names these kinds in `.agents/connectors.md`.
- A handler never ignores part of its input. What the vendor cannot take is `unsupported` in the adapter's `fields`,
  and core refuses it before the handler is called.
- Core validates every handler result against the unified read schema before returning it to the host.
- `update` with `expectedVersion` when the vendor supports concurrency tokens sends it; when the vendor does not, and
  `optimisticConcurrency` is false, core rejects the call with `unsupported` before calling the handler.

## 6. Call context

```ts
export interface CallContext {
  readonly tenant: Tenant;                 // the company of this handle
  readonly access: 'read' | 'read_write';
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
  // Sends, applies core policy, classifies the response. On 'ok' parses the body as JSON and returns it through
  // the schema. This is the single trust boundary where unknown data becomes typed.
  json<T>(request: HttpRequest, schema: z.ZodType<T>, classify?: Classifier): Promise<Result<{ value: T; response: HttpResponse }>>;
  text(request: HttpRequest, classify?: Classifier): Promise<Result<HttpResponse>>;
}
export type Classifier = (response: HttpResponse) => Classification;
```

- `JsonValue` is a JSON value type defined in core without recursion in its declaration where TypeScript allows it;
  if a self-referencing type alias is unavoidable for JSON, it is the one documented exception, limited to `JsonValue`,
  and no function traverses it recursively.
- Each adapter has one `classify.ts` that knows the vendor's error shapes. Status codes alone are not enough for
  several vendors (QuickBooks returns faults with 400; Xero returns validation errors in 400 with an element list;
  Zoho returns a `code` field with 200 or 4xx). Classification reads the body when needed.
- Which classifier reads a response: the one the request passes, when it passes one; otherwise the default of the
  context. In a CallContext the default is `Adapter.classify` of the adapter serving the call; `inspect` runs in the
  context of the connector's first adapter, so that adapter's. In an AuthContext it is `ConnectorAuth.classify`. A
  request passes its own classifier only when it needs a different reading, for example to name the unified field a
  write refusal is about.
- Core handles: network errors, aborts, timeouts, the 401 refresh-and-retry, and retries per the policy.

## 8. Pagination helpers

Core exports helpers connectors use to encode cursors, so every connector's cursor is opaque and versioned the same
way: `encodeCursor({ v: 1, ...fields })` produces a base64url JSON string; `decodeCursor(cursor, schema)` returns a
Result. Core wraps it with the connector's and the adapter's id. A cursor from another connector returns
`validation_failed`; one whose adapter is gone, or that the adapter can no longer read, returns `cursor_expired`.

## 9. Connector checks

`billfold/connector` exports `checkConnector(connector, options)`, which returns every fault it finds. The connector
contract suite runs it, so a faulty connector does not ship, and hosts do not pay for the checks at run time. The faults:

- the manifest or a config field fails its schema;
- two config fields of one connector share a key, or a `choice` field has no choices;
- two adapters of one connector share an id;
- an object has handlers but no entry in an adapter's `capabilities.objects`, or the reverse;
- the `fields` of an object miss a field of the unified type, or name one it does not have;
- a report is declared with neither a handler nor the data core needs to compute it (ledger handler and account list for
  statements; for aging, the invoice, credit note and payment lists or the bill, vendor credit and bill payment lists, and the contact list). A statement with a handler needs only the account list, and an aged report with a handler only the contact list;
- a report lists a basis other than `accrual` and has no handler, since core computes accrual only;
- an adapter has a report handler for a report its capabilities do not list;
- `optimisticConcurrency` is true for an object with no `update`.

## 10. Testkit suites

A connector ships only when it passes both suites, for every adapter. The first is given the connector's options and
fixtures; the second knows nothing about it.

### 10.1 Connector contract suite

`billfold/testkit` exports `runConnectorContract({ module, options, fixtures })` and returns every fault it finds, like the
client suite. A connector's test file calls it once:

```ts
const faults = await runConnectorContract({
  module: await import('@billfold/<id>'),
  options: { ... },
  fixtures: new URL('../fixtures/', import.meta.url),
});
```

`module` is the package's namespace, so check 11 can see every export. `fixtures` is the folder that holds one folder per
adapter. Every operation that an adapter's capabilities declare for an object needs a fixture with a success answer,
and a `list` also needs one whose page has a next cursor, for check 3, unless a list fixture of the object is marked
`complete`. A page marked `complete` that has a next cursor is a fault. Each one missing is a fault at
`fixtures/<adapter>/<object>`. The suite runs `checkConnector`, and then, for each adapter and each declared operation,
against the mock fetch:

1. A success response from fixtures maps to a value that passes the unified read schema. When the fixture has
   `before`, the operation sends exactly one request for each of its answers.
2. Every error fixture classifies to its expected error code and retryability.
3. A list with two pages walks both pages and stops; a repeated cursor ends with `internal`. The suite takes each list
   fixture whose page has a next cursor, with a list fixture of the same object whose page has none. It walks the list,
   answers the first request with the first fixture and every later request with the second, and checks that the walk
   gives the items of both pages after two requests. Then it answers the first two requests with the first fixture,
   and checks that the walk ends with `internal` after those two. A third request means the next cursor changed though
   the answer did not; the suite answers it with the second fixture, so the walk ends there and not at the page limit
   of core, and reports the fault. It skips this second walk for a first page marked `cursorFromRequest`: when the
   connector builds the next cursor from the request (a start position, a date window), the same answer twice cannot
   repeat it.
4. A write sends a request whose body matches the recorded expected request fixture. The suite runs each fixture of a
   `create`, `update`, `void` or `delete` with a success answer, which must have `request`, and checks that one of the
   requests it sends has that body: the same text when `request` is a string, else the same JSON.
5. A `401` triggers exactly one refresh and one retry. For each adapter the suite takes its first fixture with a success
   answer, answers the first request with a `401` and no body, the refresh with `auth/refresh.json`, and the retry with the
   fixture's answer.
6. Every field declared writable changes the request when its value changes, and every field declared readable is filled
   by at least one fixture. No fixture fills a field declared unreadable.
   The suite looks at each object of an adapter that has a fixture of `get`, `list`, `create`, `update` or `void` with a
   success answer; `delete` and `list_deleted` give no fields of the object. Every field without fields of its own that
   the table declares readable must have a value in what one of those fixtures gives, and no fixture may give a value in
   a field the table declares unreadable. `null` and an empty list are not values. For each operation `create` and `update` with such a fixture, every field without fields of its
   own that the table declares writable for the operation must have a value in the `input` of one of them. In each such
   fixture, the suite changes each of those values alone and checks that the requests it sends change. It changes a
   boolean to the other one, a number by one, and a text to another of the values the table lists for the field, else
   another value of its enum, else by moving its last letter or digit one step up, or one step down when the handle
   refuses that. A value that the handle refuses in every changed form is not checked.

In checks 1, 4, 6 and 9, a handle that reads the company, as a write does for its home currency, is given without a
request what the adapter's first `company` fixture of `get` with a success answer gives, since the answer of the
fixture under test is not a company. The `company` fixtures themselves, and check 5, run on the adapter as it is.
7. The connector's id and name, adapter ids, vendor codes and the text of error fixtures appear nowhere in what the functions and
   the handle return. For `session` and `credentials`, which are opaque, the host's documentation says not to read them.
   For each adapter the suite runs each of its fixtures and reads every text in what the handle gives, and in its
   capabilities. A text fails when it holds one of those texts with no letter or digit right before or after it. The
   texts of error fixtures are the texts in their answers, which hold the vendor codes too.
8. Adapters given fixtures of the same record return the same id for it. The suite runs each fixture of `get`, `list`,
   `create`, `update` or `void` with a success answer, and compares the ids of the records each gives, in order, with
   those of the same `<object>/<case>.json` in the first adapter folder that has it.
9. A rate-limit response with a delay is retried after exactly that delay on the fake clock (no real waiting). The suite
   runs each fixture whose `expected` has `retryAfterMs`, answers every request with it, and checks the time between the
   requests. A read must be retried when the delay is within the retry policy.
10. `configure` accepts the options, and refuses them with the right key in `issues` when a required one is missing, a
    choice is not in the list, or a key is unknown.
11. The package exports the connector and nothing else.

Fixture layout per connector: `test/fixtures/<adapter id>/<object>/<case>.json`, each file one object:

```ts
{
  source: string,          // the vendor doc URL, or 'sandbox YYYY-MM-DD'
  operation: Operation,    // the operation, such as 'create'; the object is the folder name
  input?: JsonValue,       // for a write: the unified argument the handler is called with
  id?: string,             // for get, update, void and delete: the id the handler is called with; '1' when left out
  complete?: true,         // for a list: the page holds every record, because the vendor answers every record in one page
  cursorFromRequest?: true, // for a list: the next cursor comes from the request, not from the answer
  request?: JsonValue,     // for a write: the request the connector must send for `input`
  before?: Response[],     // the answers to the requests the operation sends before its last one, in order; each a success
  response: Response,      // the answer to the last request: { status: number, headers: Record<string, string>, body: JsonValue }; a string body is the raw text, so '' is no body; any other value is sent as JSON
  expected?: { code: ErrorCode, retryable: boolean, retryAfterMs?: number },  // required when status is not 2xx
}
```

The suite answers the requests of an operation in turn: first each answer of `before`, then `response`, which also
answers every request after it, such as a retry. A fixture without `before` answers every request with `response`.
Wherever a check below counts requests, one call of the operation counts as one request for each answer of its
fixture.

The answers of the vendor's sign-in service belong to no adapter. They live in `test/fixtures/auth/<step>.json`, where the
step is `exchange`, `refresh` or `revoke`, in the same format without `operation`, `input` and `before`. Check 5 needs
`auth/refresh.json`.

The case name is free text. The same `<object>/<case>.json` path in two adapter folders describes the same record (check
8). Every fixture names its source. Sandbox fixtures are scrubbed (see AGENTS.md).

### 10.2 Client suite

`billfold/testkit` exports `runClientSuite({ open })`. `open()` returns a connection handle, and that is
all the suite gets. It is one client, written only against the unified interface, and it runs unchanged against every
connector and every adapter. It has no option that says which one it is running on, and no connector may add a case to it or
skip one.

It reads `capabilities()` and then:

1. Uses everything that is listed: each operation, writable field, value, create mode and report. Each call works, and what
   was written is what is read back.
2. Tries what is not listed. Each call returns `unsupported` with the right paths, and no request is sent.
3. Causes each error a client can cause (an unknown id, a stale version, invalid input) and checks the code.

A system may lock a record once it has been used, such as a credit allocated to a document. So when the record being
updated has allocations, the suite takes `rejected` with reason `record_in_use` as a right answer, as well as success.
Each type that lists `update` still needs one update that works: when every update of a type is refused as in use, the
suite reports it.
The record the suite makes to void or to delete carries no allocations when the system takes a sample without them, so
a void or a delete is never refused because the record is in use. A record that must have allocations, such as a
payment in some systems, keeps them.

For a real connector it runs in `npm run test:live`, against the vendor's sandbox, and a connector release needs it to
pass for every adapter. It is not part of `npm test`: there the connector's own unit tests, the contract suite and one or
two happy-path tests through `connect` stand in front of it, each on mocked vendor calls (`build-and-test.md` section
11). In core it runs in `npm test` against the testkit's fake connectors.

The swap test runs in core with the testkit's two fake connectors: one client that signs in, connects and uses the handle,
run twice with nothing changed but the connector and its options.
