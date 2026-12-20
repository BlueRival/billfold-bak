# Contributing

Thank you for helping. This page says how to build and test Billfold and how a change gets merged and released.

## Before you start

- Open an issue first, or take an open one, and say on it that you work on it. Every change has an issue, and one pull
  request closes one issue.
- A vulnerability is never reported in a public issue. See [SECURITY.md](SECURITY.md).
- Read [AGENTS.md](AGENTS.md): it holds the rules of the library and points to the design in `.agents/`. The main one:
  nothing a function or a handle returns tells the caller which accounting system is behind it. What differs between
  systems is described by capabilities, in accounting terms.

## Build and test

Use the Node.js version in `.nvmrc` (`nvm use`), then:

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run typecheck:package
npm run metrics
```

- `npm test` runs every unit and contract test, with coverage. It needs no network and no accounts.
- `npm run typecheck:package` builds the package and checks it as a user sees it, with `import` and with `require`.
- `npm run metrics` measures coverage, test count, test time, lint warnings and package size, and fails when one is
  worse than the bar in `metrics.json`.
- A commit runs the formatter, the linter and the type check first (a pre-commit hook).

GitHub runs the same checks on every pull request, on every Node.js line the package supports
(`.github/workflows/ci.yml`).

New code comes with its tests, written first. A test that passes only some of the time is a bug.

## Open a pull request

1. Work on a branch of its own, made from `main`.
2. Fill in the pull request template:
   - `## What changes` and `## Checked`: what the change does, and how you checked it.
   - `## Change log`: what a user of the library would notice, one item each. A change with nothing for users has one
     entry that starts with `Internal:`.
   - `## Change scope`: one line, `change_scope: revision`, `minor` or `major`. `revision` fixes something, `minor`
     adds something, `major` breaks something a user relies on, such as the name of a function, type, field or error
     code. A `major` change comes with an upgrade note in its change log entry.
3. End the description with `Closes #<issue number>`.
4. Every required check passes.
5. An admin of the repository reviews and approves it. Nobody sets a version or a tag by hand.
