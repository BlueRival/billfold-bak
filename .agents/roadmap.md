# Roadmap

Milestones run in order. Each ends with working, tested software, a report to the owner (what was done, what was
decided inside the design, open questions, metrics before and after), and the owner's review before the next one
starts. A milestone with an unsettled specific is reported as partly done, naming it.

## M0. Scaffold

- Do: root `package.json`, the TypeScript, oxlint, Prettier and vitest configs, the lint rules in
  `build-and-test.md` section 5 with their own tests, core exporting one schema, the build, the consumer
  checks, `metrics.json` and `npm run metrics`, the pre-commit hook, the CI workflow file.
- Done when: `npm run lint`, `npm run typecheck`, `npm run build`, `npm test`, `npm run typecheck:package` and
  `npm run metrics` pass; the consumer files load it with `import` and with `require`; the recursion rule
  flags a recursive fixture and passes a loop.

## M1. Unified model

- Do: every schema in `unified-model.md`, the money helpers with the ISO 4217 table, `Result`, error helpers.
- Done when: unit tests cover each refine (calendar dates, debits equal credits, allocation totals, currency digits),
  money round trips for currencies with 0, 2 and 3 digits, and the inferred types compile in a type test file.

## M2. Core runtime

- Do: HTTP client with classification and retries, limiter, clock, ids, logger, `connect`, the
  sign-in functions, credential refresh, connection handle with input and output validation, pagination, `onRequest`.
- Done when: the required credential refresh cases in `build-and-test.md` pass; retries and limiter are proven on
  the fake clock.

## M3. Testkit and fake connector

- Do: mock fetch, fake clock, fixture loader, `checkConnector`, `runConnectorContract`, `runClientSuite`, and two fake connectors (in
  testkit's tests) with different capabilities. One uses every part of the contract, with two adapters live at once.
- Done when: both fake connectors pass both suites, and a deliberately broken copy fails each of the suites' checks; the
  swap test passes (`connector-contract.md` section 10.2); a company moves from the old adapter to the new one
  with the ids the host saved still working; `checkConnector` reports each fault.

## M4. Computed reports

- Do: the computed report functions in `architecture.md` section 6. Every report is computed until M5.
- Done when: the required computed report cases pass.

## M5. QuickBooks Online connector

- Do: everything in `connectors.md` section 1, and the native report contract (`ReportHandlers`, `NativeReportOf`) with
  core's choice between native and computed (`architecture.md` section 6), designed against the QuickBooks report API.
- Done when: the contract suite passes with doc-sample fixtures; the client suite passes against the sandbox; live tests against a sandbox company pass for every
  declared operation; the computed reports match native ones on the sandbox data (difference of zero); unsettled items
  are settled and recorded in `connectors.md`.
- Needs first: an Intuit developer app and sandbox (owner).

## M6. Xero connector

- Same shape as M5 for `connectors.md` section 2. Needs a Xero developer app and demo company (owner).

## M6b. Connector repositories

- Do: what `build-and-test.md` section 11 lists. Core is released at a 0.0.x version that has the current contract and
  testkit. A first connector repository is made by moving Xero, with its history; it becomes the pattern the others
  copy. QuickBooks moves the same way. Each moved connector gets its one or two happy-path tests through `connect`.
  This repository then holds core only: the `connectors/` folder, the workspaces, and the connector parts of the
  build, pack test and release path are removed.
- Done when: each connector repository passes its checks and publishes a 0.0.x version that installs beside core from
  npm; core's checks pass with no connector in this repository.
- Every connector from M7 on starts in its own repository.

The order of connectors is the owner's: QuickBooks, Xero, Sage Intacct and FreshBooks first.

## M7. Sage Intacct connector

- Same shape for section 3. Blocked until the owner arranges Intacct developer access and a sandbox.

## M8. FreshBooks connector

- Same shape for section 5. Needs a FreshBooks developer app and test account (owner).

## M9. Zoho Books connector

- Same shape for section 4. Needs a Zoho developer client and a trial organization (owner).

## M10. NetSuite connector

- Same shape for section 6. Needs a NetSuite developer or sandbox account (owner); cost and lead time are likely.

## M11. Webhooks

- Do: design the unified change event in `unified-model.md` first (owner review), then `verify` per connector.

## M12. Release 0.1.0

- Do: READMEs, generated capability table, release tool proposal, publish of 0.1.0 (owner).
- Done when: the owner has published, and a fresh project installs and runs each example from npm.

## Later, each designed in the spec before code

The optional auth, transport and storage packages (designed in `auth.md`, for the owner's review; the owner sets
their place in the order). Client credentials (Intacct) and JWT bearer (NetSuite) grants; bank transactions;
attachments; estimates and purchase orders; historical aging; cash basis computed reports; a shared limiter example;
Sage Accounting connector.
