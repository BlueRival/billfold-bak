# Roadmap

Milestones run in order. Each ends with working, tested software, a report to the owner (what was done, what was
decided inside the design, open questions, metrics before and after), and the owner's review before the next one
starts. A milestone with an unsettled specific is reported as partly done, naming it.

## M0. Scaffold

- Do: root `package.json`, `tsconfig.base.json`, ESLint config with the rules in
  `build-and-test.md` section 5 (including `tallio/no-recursion` with its own tests), vitest config, empty
  core exporting one trivial function, the dual build, `scripts/` for the CommonJS package marker and ASCII
  check, `examples/` consumer smoke tests, `metrics.json` and `npm run metrics`, CI workflow file.
- Done when: `npm run lint`, `npm run build`, `npm test`, `npm run check:package` and `npm run metrics` pass; the three
  example projects import the trivial function; the recursion rule flags a recursive fixture and passes a loop.
- Needs first: owner approval of the dev dependencies by name.

## M1. Unified model

- Do: every schema in `unified-model.md`, the money helpers with the ISO 4217 table, `Result`, error helpers.
- Done when: unit tests cover each refine (calendar dates, debits equal credits, allocation totals, currency digits),
  money round trips for currencies with 0, 2 and 3 digits, and the inferred types compile in a type test file.

## M2. Core runtime

- Do: HTTP client with classification and retries, limiter, clock, ids, logger, store interface and `MemoryStore`,
  refresh coordination, registry with registration checks, auth flow, connection facade with input and output
  validation, pagination, hooks.
- Done when: the required refresh coordination cases in `build-and-test.md` pass; retries and limiter are proven on
  the fake clock; registration checks reject each invalid manifest case.

## M3. Testkit and fake connector

- Do: mock fetch, fake clock, fixture loader, `runConnectorContract`, a fake connector (in testkit's tests) that uses
  every part of the contract.
- Done when: the fake connector passes the contract suite, and a deliberately broken copy fails each of the six suite
  checks.

## M4. Computed reports

- Do: the report functions in `architecture.md` section 6 and the `source: auto` choice in the facade.
- Done when: the required computed report cases pass.

## M5. QuickBooks Online connector

- Do: everything in `connectors.md` section 1.
- Done when: the contract suite passes with doc-sample fixtures; live tests against a sandbox company pass for every
  declared operation; the computed reports match native ones on the sandbox data (difference of zero); unsettled items
  are settled and recorded in `connectors.md`.
- Needs first: an Intuit developer app and sandbox (owner).

## M6. Xero connector

- Same shape as M5 for `connectors.md` section 2. Needs a Xero developer app and demo company (owner).

## M7. Sage Intacct connector

- Same shape for section 3. Blocked until the owner arranges Intacct developer access and a sandbox.

## M8. Zoho Books connector

- Same shape for section 4. Needs a Zoho developer client and a trial organization (owner).

## M9. FreshBooks connector

- Same shape for section 5. Needs a FreshBooks developer app and test account (owner).

## M10. NetSuite connector

- Same shape for section 6. Needs a NetSuite developer or sandbox account (owner); cost and lead time are likely.

## M11. Webhooks

- Do: design the unified change event in `unified-model.md` first (owner review), then `verify` per connector.

## M12. Release 0.1.0

- Do: READMEs, generated capability table, release tool proposal, publish of 0.1.0 (owner).
- Done when: the owner has published, and a fresh project installs and runs each example from npm.

## Later, each designed in the spec before code

Client credentials (Intacct) and JWT bearer (NetSuite) grants; bank transactions; attachments; estimates and purchase
orders; historical aging; cash basis computed reports; a shared limiter example; Sage Accounting connector.
