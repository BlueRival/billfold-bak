# Change log

## 0.0.25 - 2026-12-24

- The client suite no longer writes a line for an item without an account, where another item has one.

## 0.0.24 - 2026-12-24

- QuickBooks: a tax inclusive document without inclusive line amounts no longer stops the list it is in.

## 0.0.23 - 2026-12-24

- QuickBooks: tax codes with a tax charged on another tax are listed, with their exact rate.

## 0.0.22 - 2026-12-24

- Internal: SonarQube Cloud analyzes the code.

## 0.0.21 - 2026-12-24

- Internal: the badge row shows only results from a test, a scanner or an outside service.

## 0.0.20 - 2026-12-24

- Internal: the metrics no longer depend on bestpractices.dev.

## 0.0.19 - 2026-12-24

- Journal lines have `taxAmount`, and journal entries with tax balance.
- Xero: a journal entry made with tax included shows amounts without tax.

## 0.0.18 - 2026-12-24

- Internal: research notes for Sage Accounting.

## 0.0.17 - 2026-12-24

- QuickBooks: the currency of a new customer or vendor can be set.

## 0.0.16 - 2026-12-24

- QuickBooks: outside the US, every tax rate that a record names can be read, and the UK reverse charge rates are listed.

## 0.0.15 - 2026-12-24

- Internal: a slow machine no longer fails a test.

## 0.0.14 - 2026-12-24

- QuickBooks: the balance sheet works for UK companies.

## 0.0.13 - 2026-12-24

- QuickBooks: ledger lines of UK and Canadian companies have the right source type.

## 0.0.12 - 2026-12-24

- QuickBooks: ledger lines and the general ledger show the right home currency amounts for transactions in a foreign currency, and include exchange gains and losses.

## 0.0.11 - 2026-12-24

- Xero: the profit and loss and the trial balance work for organisations outside the US that have currency gains.

## 0.0.10 - 2026-12-24

- Core is now the npm package `@billfold/server`. Install it and import from it. The package `billfold` still works: it gives you everything from `@billfold/server`.

## 0.0.9 - 2026-12-24

- Internal: built and checked with TypeScript 7.1.2. change_scope: revision Closes #180

## 0.0.8 - 2026-12-24

- Internal: a failed publish shows npm's reason.

## 0.0.7 - 2026-12-24

- Internal: the live tests record the times of their requests and answers.

## 0.0.6 - 2026-12-24

- Internal: Bump fast-check from 4.11.0 to 5.0.1

## 0.0.5 - 2026-12-24

- Internal: a test checks the website folder before a release.

## 0.0.4 - 2026-12-24

- Internal: Dependabot updates the packages of the release scripts too.

## 0.0.3 - 2026-12-24

- `toMinorUnits` no longer takes seconds for text with a very long fraction.

## 0.0.2 - 2026-12-24

- Added: the unified model, the core runtime, the testkit (`billfold/testkit`) and the computed reports, built since 0.0.1.
- Changed, for connector authors: `ConnectorAuth` has a required `classify`, and the adapter's classifier reads a call's responses unless a request brings its own.
- Changed, for connector authors: `CallContext` no longer has `access`.
