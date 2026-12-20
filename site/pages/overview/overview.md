Billfold is in development. The model of accounting data and the core that runs connectors are built; the first
connectors, for QuickBooks Online and Xero, are next. Test releases are on
[npm](https://www.npmjs.com/package/billfold) and do not connect to any system yet.

## Overview {#points}

### One interface for many systems

Your app reads and writes accounts, contacts, invoices, bills, payments, journals and financial reports through one
set of TypeScript types, whichever accounting system a customer uses.

### Built for apps with many customers

Each of your customers links their own company, in the system they already use. The code that works with the company
is the same for every system.

### Says what each system can do

Systems differ. Billfold lists what each one supports, in accounting terms, and anything else returns a typed "not
supported" result, never a silent gap.

### Keeps nothing

Billfold has no storage. Your app holds each customer's sign-in and passes it in, and Billfold tells your app when it
changes, so your app can save it.

### Returns outcomes as values

Not found, rejected and rate limited come back as typed results. A throw means a bug.

### Handles the plumbing once

Retries, rate limits, token refresh and paging live in Billfold, the same for every system.
