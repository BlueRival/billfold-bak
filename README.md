# Billfold

One TypeScript interface for many online accounting systems.

**Status: early placeholder.** This version contains draft types only. It does not connect to any accounting system
yet, and any type may change before 1.0.0. Do not build on it yet.

## What it will do

An application will link its customers' accounting companies, each through the system that customer uses, then read
and write accounts, contacts, invoices, bills, payments, journals and financial reports through one set of types.

Connectors are planned for QuickBooks Online, Xero, Sage Intacct, Zoho Books, FreshBooks and NetSuite. Billfold is not
affiliated with or endorsed by any of these vendors.

## Install

```sh
npm install billfold
```

## Example

This version has types to look at, and nothing to run:

```ts
import type { Account, Page, Result } from 'billfold';

function accountNames(result: Result<Page<Account>>): readonly string[] {
  return result.ok ? result.value.items.map((account) => account.name) : [];
}
```

## Links

- Home page: https://bluerival.com/billfold
- Source: https://github.com/BlueRival/billfold
- Issues: https://github.com/BlueRival/billfold/issues

## License

MIT
