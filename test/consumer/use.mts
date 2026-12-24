// A user's file that loads billfold with import. It is type checked, never run.

import {
  CurrencyCode,
  InvoiceCreate,
  LocalDate,
  connect,
  createLimiter,
  fromMinorUnits,
  startSignIn,
  toMinorUnits,
} from '@billfold/server';
import type {
  BillfoldError,
  Connection,
  Connector,
  Invoice,
  Limiter,
  Options,
  Page,
  Report,
  Result,
  SavedCredentials,
} from '@billfold/server';
import { ConnectorManifest, encodeCursor } from '@billfold/server/connector';
import type { Classifier } from '@billfold/server/connector';
import {
  FakeClock,
  mockFetch,
  runClientSuite,
  runConnectorContract,
} from '@billfold/server/testkit';
import type { ConnectorContractSetup } from '@billfold/server/testkit';

// The text and the numbers of a record are plain strings and numbers to a reader.
const date: LocalDate = LocalDate.parse('2026-12-13');
const text: string = date;
const currency: CurrencyCode = CurrencyCode.parse('USD');

// A field that may be absent is left out, or read as possibly undefined.
export const describe = (invoice: Invoice): string =>
  `${invoice.number ?? 'no number'} ${invoice.status} ${text}`;

export const isIn = (invoice: Invoice): boolean =>
  invoice.currency === currency;

export const create = (contactId: Invoice['contactId']): InvoiceCreate => ({
  contactId,
  issueDate: date,
  currency,
  taxMode: 'none',
  lines: [{ amount: 1250, tracking: [] }],
  post: false,
});

// One test of `ok` tells the value from the error.
export const first = (
  result: Result<Page<Invoice>>,
): Invoice | BillfoldError | undefined =>
  result.ok ? result.value.items[0] : result.error;

// `kind` tells one report from another.
export const netIncome = (report: Report): readonly number[] =>
  report.kind === 'profit_and_loss' ? report.netIncome : [];

console.error(InvoiceCreate.safeParse({}).success);

// An amount is shown from a record, and read from what a person typed.
export const show = (invoice: Invoice): string | undefined => {
  const shown = fromMinorUnits(invoice.total, invoice.currency);
  return shown.ok ? shown.value : undefined;
};

export const read = (typed: string): Result<number> =>
  toMinorUnits(typed, currency);

// A host signs a user in, saves what it gets, and opens a handle to one company.
const limiter: Limiter = createLimiter();

export const signIn = async (
  connector: Connector,
  options: Options,
): Promise<string | undefined> => {
  const started = await startSignIn({
    connector,
    options,
    access: 'read_write',
    redirectUri: 'https://app.test/callback',
    state: 'state',
  });
  return started.ok ? started.value.url : undefined;
};

export const open = async (
  connector: Connector,
  options: Options,
  credentials: SavedCredentials,
): Promise<Result<Connection>> =>
  await connect({
    connector,
    options,
    credentials,
    companyId: 'acme',
    updateCredentials: async refresh => await refresh(credentials),
    limiter,
  });

// The text and the numbers of a new record are plain too.
export const bill = async (books: Connection): Promise<string | undefined> => {
  const made = await books.bills.create({
    contactId: 'c1',
    issueDate: '2026-12-13',
    currency: 'USD',
    taxMode: 'none',
    lines: [{ amount: 1250, tracking: [] }],
    post: true,
  });
  return made.ok ? made.value.id : made.error.code;
};

export const total = async (books: Connection): Promise<number> => {
  let sum = 0;
  for await (const invoice of books.invoices.all({ pageSize: 100 })) {
    sum += invoice.ok ? invoice.value.total : 0;
  }
  return sum;
};

// A connector is written against the connector entry.
export const manifest = ConnectorManifest.parse({
  id: 'books',
  name: 'Books',
  pkce: true,
});

export const classify: Classifier = ({ status }) =>
  status === 200 ? { kind: 'ok' } : { kind: 'error', code: 'unavailable' };

export const nextPage = (page: number): string => encodeCursor({ v: 1, page });

// A connector's tests use the testkit entry: a mock fetch, a fake clock, the connector contract
// suite and the client suite.
export const replay = mockFetch(() => ({ status: 200, body: {} }));
export const clock = new FakeClock();
export const suite = async (books: Connection): Promise<number> =>
  (await runClientSuite({ open: async () => await Promise.resolve(books) }))
    .length;
export const contract = async (
  setup: ConnectorContractSetup,
): Promise<number> => (await runConnectorContract(setup)).length;
