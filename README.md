# Billfold

[![CI](https://github.com/BlueRival/billfold/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/BlueRival/billfold/actions/workflows/ci.yml)
[![Security](https://github.com/BlueRival/billfold/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/BlueRival/billfold/actions/workflows/security.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/BlueRival/billfold/badge)](https://scorecard.dev/viewer/?uri=github.com/BlueRival/billfold)
[![npm](https://img.shields.io/npm/v/billfold)](https://www.npmjs.com/package/billfold)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

One TypeScript interface for many online accounting systems.

**Status: test release.** This version does not connect to any accounting system yet, and anything in it may change
before 1.0.0. Do not build on it yet.

## What it will do

An application will link its customers' accounting companies, each through the system that customer uses, then read
and write accounts, contacts, invoices, bills, payments, journals and financial reports through one set of types.

Connectors are planned for QuickBooks Online, Xero, Sage Intacct, Zoho Books, FreshBooks and NetSuite. Billfold is not
affiliated with or endorsed by any of these vendors.

## Install

```sh
npm install billfold
```

Node.js 22.18.0 or newer. Works with `import` and with `require`.

## Example

What exists so far is the first type of the model, a calendar date that has been checked:

```ts
import { LocalDate } from 'billfold';

const dueDate: LocalDate = LocalDate.parse('2026-12-13');

LocalDate.safeParse('2026-02-30').success; // false: not a real date
```

## Links

- Home page: https://bluerival.com/oss/billfold
- Source: https://github.com/BlueRival/billfold
- Issues: https://github.com/BlueRival/billfold/issues

## License

MIT
