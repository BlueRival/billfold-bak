# Billfold

Billfold is an open-source TypeScript library that puts one interface in front of many online accounting systems.
A host application passes a connector and its settings to `billfold.connect` and gets back a handle to one company in one
accounting system. Through the handle it reads and writes accounts, contacts, invoices, bills, payments, journals
and financial reports through one set of types, whichever system is behind the handle.

- Core is the npm package `@billfold/server`, with `package.json` and `src/` at the root of the repo.
- The npm package `billfold`, in `pointer/`, only points to `@billfold/server`. Nothing here imports it.
- Core holds everything that is the same for every accounting system.
- Each connector is its own npm package, `@billfold/<id>` (for example `@billfold/xero`), in its own repository,
  `BlueRival/billfold-<id>-connector`; until it moves there, in `connectors/<id>/`. It is
  the only code that knows one vendor's API. It translates between that vendor's language and the unified model.
- Every package ships ESM, CommonJS and type declarations, so TypeScript and plain JavaScript (`import` or
  `require`) projects use the same packages.

The full specification is in `.agents/`. This file holds the rules that apply to every change, and the manifest
of which spec file to read for which work.

## Status

Built: the scaffold (M0), the unified model (M1, `src/model/`), the core runtime (M2, `src/runtime/`), the testkit
(M3, `src/testkit/`), the computed reports (M4) and the QuickBooks Online connector (M5, `connectors/quickbooks/`).
The Xero connector (M6, `connectors/xero/`) is in progress. Next is M6b: core is released for connector repositories,
and each connector moves to its own repository. Core alone connects to no accounting system; a host installs a
connector for that. Work follows `.agents/roadmap.md` milestone by milestone, in order.

## Manifest: read before acting

| Read | When |
|---|---|
| `.agents/architecture.md` | Before any work on core (`src/`), and before deciding where any piece of logic lives. |
| `.agents/unified-model.md` | Before writing or changing a unified schema, a type, a mapping to or from a vendor, or a report. |
| `.agents/connector-contract.md` | Before writing or changing a connector, the connector interface, or the testkit. |
| `.agents/auth.md` | Before any work on the optional auth, transport or storage packages, or on `refreshSignIn` and `signInEndsAt` in core. |
| `.agents/connectors.md` | Before working on one specific connector: the decisions already made for that vendor. |
| `.agents/vendors/<vendor>.md` | Before writing code against a vendor's API: research notes with a source URL per fact. |
| `.agents/build-and-test.md` | Before changing packaging, build, lint, test setup, CI, dependencies, or the metrics. |
| `.agents/roadmap.md` | Choosing the next piece of work, or deciding whether a milestone is done. |
| `.agents/vendors/prior-art.md` | Considering reuse of an existing open-source project or spec. |

## Rules for every change

### Design is settled here; questions come back

- The spec in `.agents/` is the design. Build what it says.
- Engineering choices inside the design (how a function is structured, how a test is made fast) are yours.
- A question the spec does not settle (a new public type, a new field in the unified model, a new error code, a
  change to a contract, wording a user of the library will read) is not answered in code. Stop, write the question
  down with a recommendation and the evidence, and bring it to the project owner.
- When code and spec disagree, the spec wins until the owner changes it. When the spec is wrong, say so; do not
  quietly code around it.

### Read the vendor's manual

- Never guess an API specific: endpoint, parameter, default, limit, format, status code, error shape, field.
- `.agents/vendors/` holds research notes with a source URL per fact. They are a starting point. Before coding a
  specific, open the vendor's official page named in the note and confirm it.
- A specific marked "NOT STATED IN DOCS" or listed as unsettled in `.agents/connectors.md` is settled by a real
  call against a sandbox, never by assumption. Until then the feature that depends on it is not done, and the
  milestone report names it.
- Each mapping module names, in a comment at its top, the vendor pages it was written from.

### TypeScript

- `strict` plus `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noImplicitOverride`,
  `noPropertyAccessFromIndexSignature`, `useUnknownInCatchVariables`.
- No `any`. No type assertions (`as`, `<T>x`, non-null `!`). No comment that switches a lint rule or the type check off.
- The `unknown` keyword is not written anywhere. A value nothing has checked goes straight into a zod schema. Lint
  enforces this.
- zod schemas are the single source of truth. Every public data type is `z.infer` of a schema. Never write a type
  by hand that a schema already describes.
- All data is `readonly`. Functions never modify their inputs; they return new values.
- No classes for data. Data is plain objects that survive JSON. Classes are allowed for stateful runtime parts
  (for example the limiter) when they make the code simpler.
- Exhaustive handling of every discriminated union, checked by the compiler (`satisfies never` in the default
  branch).
- No recursion of any kind: not direct, not mutual, not bounded. Use loops or an explicit stack. Recursive type
  aliases are also avoided; trees are represented as flat lists with depth and parent index.
- Expected outcomes (not found, rejected, rate limited, unsupported) are typed results, never throws. A throw
  means a programming error by the caller or a bug in Billfold.

### Boundaries

- Core never contains a vendor name, endpoint, field name, status code or quirk. If core needs to know about a
  vendor behavior, the connector contract gets a generic concept for it, decided in the spec first.
- The measure of success: for any correctly written host, the arguments of `connect` can be swapped for those of any other
  connector, at any time, and the code that uses the handle works fully with whatever the new system supports.
- Billfold is a stateless module: named function exports, no storage, no library instance, no registry, no module-level
  state. Functions take everything as arguments and return a value or a handle (`.agents/architecture.md` section 3).
- Every connector implements the same `Connector` interface, completely, and its package exports nothing else
  (`.agents/connector-contract.md` section 1).
- Nothing that a function or a handle returns carries a connector's id or a vendor's own names, codes, messages, versions or behavior. What differs between
  systems is a value in `Capabilities`, in accounting terms (`.agents/architecture.md` section 3.5).
- A connector ships only when it passes the one client suite, unchanged, for every adapter
  (`.agents/connector-contract.md` section 10.2).
- Each live version of a vendor's API is its own adapter inside the connector (`.agents/connector-contract.md`
  section 3).
- Connectors never implement what core already does: retries, rate limiting, token refresh coordination,
  pagination loops, report computation, validation of unified output.
- A problem is never fixed by moving it across the core/connector boundary. Fix it on the side that owns it.

### Tests

- Test first: write the test, see it fail, make it pass, commit.
- Layers, lowest first: unit tests (one piece, mocks for what it talks to), then contract tests (verified pieces
  together, a few values that exercise every part of the contract), then the layer above.
- About ten tests per unit: first what has failed, then what is likely to fail. Never test what cannot fail or
  what another test covers.
- Tests focus on one component. Core's tests never import a real connector. A connector's tests are mostly unit
  tests of the connector, plus one or two happy-path tests through `connect`; every vendor call in them is a mock
  (`.agents/build-and-test.md` section 11).
- Tests are fast: no network, no real timers, no sleeps. The clock and the network are injected mocks. A slow test
  is a defect.
- Never rely on timing for order, in code or tests. One step waits for a signal that the step before it is done.
- A test that passes only sometimes is a bug. Find the cause; never rerun until green.

### Metrics ratchet

- `metrics.json` records coverage, test count, test run time, lint warnings, and packed size,
  measured by `npm run metrics`.
- A change may hold or improve every metric. A change that makes one worse is reported (metric, before, after,
  why) and needs the owner's explicit approval before merge.

### Dependencies

- The approved dependency list is in `.agents/build-and-test.md`. Adding, replacing or upgrading across a major
  version of any dependency needs the owner's approval first.
- Everything installs into the repo (`node_modules`). Nothing is installed globally.

### Generic, public, safe

- The project's home page is `https://bluerival.com/oss/billfold`, and the publisher named in LICENSE and package
  metadata is the only company named anywhere in the repo.
- This repo is public. Apart from the publisher, nothing in it names a company, a customer, an account id, a host,
  or a business decision. Examples use invented names.
- No secrets, tokens or real customer data in code, fixtures, logs or tests. Fixtures recorded from a sandbox are
  scrubbed of tokens, ids that identify a real tenant, names, emails, addresses and amounts that came from a
  person.
- Nothing in this repo refers to a file that exists only on one person's machine.

### Code quality

- DRY within this repo: every fact has one place. Do not merge code that only looks alike; merge only the same
  fact. Never remove duplication by adding flags, modes or indirection.
- Low coupling, high cohesion, small modules. Side effects live at clear edges (HTTP, clock, the host's callbacks).
- New code leaves the code it touches at least as clean as it found it.

### Writing

- All text (docs, comments, error messages, commit messages) is plain, direct English.
- ASCII characters only. No em dashes, no curly quotes.
- Error messages say what happened and what the caller can do, without blaming.

### Work

- Small commits, one per working step, each with passing tests.
- Work on a branch; changes reach `main` through a pull request with green checks.
- Every change has a GitHub issue, and one pull request closes one issue: its description ends with
  `Closes #<number>`.
- A pull request fills in the four sections of `.github/PULL_REQUEST_TEMPLATE.md`: what changes, what was checked,
  the change log entries a user would notice (`Internal:` when there are none), and one `change_scope:` line
  (`revision`, `minor` or `major`). An admin of the repository approves it before it merges. `CONTRIBUTING.md` holds
  the same process for people.
- Publishing to npm (apart from 0.0.x test releases, which are approved) and pushing tags are the owner's decisions.

## Commands

| Command | What it does |
|---|---|
| `npm run build` | Builds the package into `dist`: CommonJS, the ESM entries and declarations. |
| `npm test` | All unit and contract tests. |
| `npm test -- test/connectors/<id>` | Tests of one connector. |
| `npm run test:live -- test/live/<id>` | Live tests against a vendor sandbox. Needs sandbox credentials in env vars. Never part of `npm test`. |
| `npm run lint` | oxlint with the type-aware rules, the search for suppression comments, and the ASCII check. |
| `npm run typecheck` | Type check of the library, its tests and the scripts. |
| `npm run typecheck:package` | Builds, then checks the package as a user sees it: types and loading, with import and with require. |
| `npm run format` | Prettier over the repo. |
| `npm run metrics` | Measures the metrics and compares them with `metrics.json`. |
