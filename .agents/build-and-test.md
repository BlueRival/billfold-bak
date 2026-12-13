# Build, packaging and tests

## 1. Toolchain

- Node.js 22 or newer (`"engines": { "node": ">=22" }`). Node 20 is past end of life.
- One npm package at the root of the repo. No workspaces.
- TypeScript, compiled by `tsc` only. No bundler.

## 2. Dependencies

Runtime:

| Package | Used by | Why |
|---|---|---|
| `zod` ^4 | core, connectors | Schemas and runtime validation. |

Development (root `devDependencies`):

| Package | Why |
|---|---|
| `typescript` | Compiler. |
| `vitest`, `@vitest/coverage-v8` | Tests and coverage. |
| `eslint`, `typescript-eslint` | Lint, including the rules in section 5. |
| `@types/node` | Node types. |
| `publint` | Checks package.json and exports of the built package. |
| `@arethetypeswrong/cli` | Checks types resolve for ESM and CommonJS consumers. |

Each of these is installed only after the project owner approves it by name. Nothing else is added without the same
approval (for example a changeset tool for releases, proposed in M12). No mock HTTP library: tests use the testkit's
mock fetch.

## 3. Package layout and output

```
package.json
tsconfig.base.json
tsconfig.json            ESM build
tsconfig.cjs.json        same, module CommonJS, outDir dist/cjs
src/
  core/
  testkit/
  connectors/<id>/
test/
dist/                    build output, not committed
  esm/                   ES modules and .d.ts
  cjs/                   CommonJS and .d.ts, plus package.json {"type":"commonjs"}
```

`package.json`, the parts that matter for packaging (each entry point in `architecture.md` section 1 has an `exports`
entry of this same shape, added when the entry point exists):

```json
{
  "name": "tallio",
  "type": "module",
  "main": "./dist/cjs/core/index.js",
  "types": "./dist/cjs/core/index.d.ts",
  "exports": {
    ".": {
      "import": { "types": "./dist/esm/core/index.d.ts", "default": "./dist/esm/core/index.js" },
      "require": { "types": "./dist/cjs/core/index.d.ts", "default": "./dist/cjs/core/index.js" }
    }
  },
  "homepage": "https://bluerival.com/tallio",
  "repository": { "type": "git", "url": "git+https://github.com/BlueRival/billfold.git" },
  "bugs": { "url": "https://github.com/BlueRival/billfold/issues" },
  "license": "MIT",
  "files": ["dist"],
  "sideEffects": false
}
```

The build is two `tsc` runs plus writing `dist/cjs/package.json`. A small Node script in `scripts/` does the last
step; no extra dependency.

## 4. TypeScript configuration

`tsconfig.base.json`: `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noImplicitOverride`,
`noPropertyAccessFromIndexSignature`, `noFallthroughCasesInSwitch`, `useUnknownInCatchVariables`, `isolatedModules`,
`verbatimModuleSyntax`, `declaration`, `declarationMap`, `sourceMap`, `target` ES2023, `lib` ES2023 plus DOM types only
for `fetch` (or `@types/node` globals; choose one and document it here). ESM build: `module` and `moduleResolution`
`NodeNext`. Source files import with `.js` extensions.

## 5. Lint rules

- typescript-eslint `strict-type-checked` and `stylistic-type-checked`.
- `no-explicit-any`, `consistent-type-assertions` with `assertionStyle: never`, `no-non-null-assertion`: error.
- `no-restricted-syntax` banning the `unknown` keyword outside an allowlist of files (the HTTP trust boundary,
  the store record parser, catch clauses).
- A local rule `tallio/no-recursion` in `eslint-rules/`: reports a function that calls itself by name, directly or as
  a method on `this`. Mutual recursion is caught in review.
- `no-restricted-imports`: core may not import any connector; connectors may import core only through
  its two entry modules (`src/core/index.ts` and `src/core/contract/index.ts`), and never each other.
- A check that every source and doc file is ASCII (a script in `scripts/`, run by `npm run lint`).

## 6. Tests

Layers:

1. Unit tests next to each module's concern, in `test/unit/`. Pure functions with plain values; runtime parts with
   the mock fetch and the fake clock. Examples: money conversion, cursor encoding, retry delay computation, limiter
   window math, refresh coordination with a store mock that forces conflicts, each mapper with each fixture.
2. Contract tests in `test/contract/`: core runtime with the testkit's fake connector; each real connector with
   `runConnectorContract` and its fixtures.
3. Package tests: `npm run check:package` runs publint and Are The Types Wrong on the built package, then the three
   `examples/` projects import the built package (TypeScript compile, `node` ESM run, `node` CommonJS run).
4. Live tests (`test/live/`, `npm run test:live`): opt-in, against vendor sandboxes, need env vars named in each
   connector's README. They settle unsettled specifics and record new fixtures (scrubbed). Never run in `npm test` or
   in CI by default.

Required cases for refresh coordination (core), each with a fake clock and a store mock:

- two concurrent calls in one process cause one vendor refresh;
- two "processes" (two core instances sharing one MemoryStore) cause one vendor refresh;
- a holder that crashes after claiming the lease is recovered after lease expiry;
- `invalid_grant` marks the grant `reauthorization_required` and fires the hook once;
- the lease is never shorter than twice the refresh timeout (options validation).

Required cases for computed reports: a fixed set of ledger lines with known totals across two fiscal years, checking
trial balance balances, P&L net income, balance sheet equation (assets = liabilities + equity including retained and
current earnings), opening and closing GL balances, aging buckets on boundaries (0, 1, 30, 31, 90, 91 days).

Speed: the whole `npm test` stays under 10 seconds on a laptop; any single test over 100 ms is a defect. No real
timers, network or file system writes in unit tests.

Coverage: thresholds in `vitest.config.ts` start at 90 percent lines and branches for core and testkit and ratchet up.
Connectors start at 85 percent.

## 7. Metrics

`metrics.json` at the root holds: line and branch coverage, test count, test run time, lint warning count
(target zero), packed size (`npm pack --dry-run`). `npm run metrics` measures and fails when any metric is worse than
recorded. Improving a metric updates the file in the same commit.

## 8. CI

GitHub Actions workflow (`.github/workflows/ci.yml`): on pull request and push to main, Node 22 and 24, `npm ci`,
`npm run lint`, `npm run build`, `npm test`, `npm run check:package`, `npm run metrics`. Third-party actions pinned
to a commit SHA. No secrets in CI; live tests do not run there.

## 9. Release

One package, one semantic version. Versions 0.0.x are test releases: the owner has approved publishing them as needed
to test packaging and deployment. Version 0.1.0 is the first real release, not before M12, and is the owner's
decision; it is published with npm provenance from CI. The release tool is proposed in M12 for the owner's approval.

## 10. Documentation

- Root `README.md`: what Tallio is, a short host example in TypeScript and in plain JavaScript, the connector list with
  a capability table generated from the manifests by a script (`npm run docs:capabilities`), and the license.
- Each connector's `README.md`: app registration steps at the vendor, factory options, scopes, limits, known gaps.
- TSDoc on every public export.
