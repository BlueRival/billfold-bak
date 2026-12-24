# Billfold

<img src="https://bluerival.com/oss/billfold/_assets/_mascot/icon_center_300.png" alt="The Billfold emperor penguin" width="180" align="right">

[![CI](https://github.com/BlueRival/billfold/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/BlueRival/billfold/actions/workflows/ci.yml)
[![Security](https://github.com/BlueRival/billfold/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/BlueRival/billfold/actions/workflows/security.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/BlueRival/billfold/badge)](https://scorecard.dev/viewer/?uri=github.com/BlueRival/billfold)
[![npm](https://img.shields.io/npm/v/@billfold/server)](https://www.npmjs.com/package/@billfold/server)
[![Socket Badge](https://badge.socket.dev/npm/package/@billfold/server)](https://badge.socket.dev/npm/package/@billfold/server)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/BlueRival/billfold/blob/main/LICENSE)

**One TypeScript interface for many online accounting systems.**

[Documentation and examples](https://bluerival.com/oss/billfold) | [Change log](https://github.com/BlueRival/billfold/blob/main/CHANGELOG.md)

**Status: test release.** This version does not connect to any accounting system yet, and anything in it may change
before 1.0.0. Do not build on it yet.

An application links its customers' accounting companies, each through the system that customer uses, then reads
and writes accounts, contacts, invoices, bills, payments, journals and financial reports through one set of types.

- **One interface:** the code that works with a company is the same for every accounting system.
- **Says what each system can do:** what a system does not support comes back as a typed "not supported" result,
  never a silent gap.
- **Outcomes are values:** not found, rejected and rate limited are typed results. A throw means a bug.
- **Keeps nothing:** no storage. Your application holds each sign-in, and Billfold tells it when to save a new one.
- **The plumbing once:** retries, rate limits, token refresh and paging live in Billfold, the same for every system.

Connectors are planned for QuickBooks Online, Sage Intacct, Xero and FreshBooks first, then more. Billfold is not
affiliated with or endorsed by any of these vendors.

<br clear="right">

## Install

```sh
npm install @billfold/server
```

Node.js 22.18.0 or newer. Works with `import` and with `require`.

## Quick start

Amounts are whole numbers of the currency's smallest unit, so totals never drift by a cent:

```typescript
import { fromMinorUnits, toMinorUnits } from '@billfold/server';

toMinorUnits('19.99', 'USD'); // { ok: true, value: 1999 }
fromMinorUnits(1999, 'USD'); // { ok: true, value: '19.99' }
toMinorUnits('19.99', 'JPY').ok; // false: yen have no cents
```

## Exports

| Export                                         | What it does                                                                      |
| ---------------------------------------------- | --------------------------------------------------------------------------------- |
| `startSignIn`                                  | Gives the address to send a user to, to link their company.                       |
| `finishSignIn`                                 | Turns what the user came back with into credentials to save, and their companies. |
| `revokeSignIn`                                 | Ends a sign-in at the accounting system.                                          |
| `connect`                                      | Opens a handle to the books of one company.                                       |
| `createLimiter`                                | Makes a limiter that handles of one account or one app share.                     |
| `toMinorUnits`, `fromMinorUnits`               | Turn a decimal amount into a whole number of minor units, and back.               |
| `LocalDate`, `Invoice`, `Contact` and the rest | zod schemas of the unified model. Each type is `z.infer` of its schema.           |
| `@billfold/server/connector`                   | What a connector package is written against.                                      |

## Links

- Home page: https://bluerival.com/oss/billfold
- Source: https://github.com/BlueRival/billfold
- Issues: https://github.com/BlueRival/billfold/issues

## License

MIT
