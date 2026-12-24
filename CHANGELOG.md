# Change log

## 0.0.2 - 2026-12-24

- Added: the unified model, the core runtime, the testkit (`billfold/testkit`) and the computed reports, built since 0.0.1.
- Changed, for connector authors: `ConnectorAuth` has a required `classify`, and the adapter's classifier reads a call's responses unless a request brings its own.
- Changed, for connector authors: `CallContext` no longer has `access`.
