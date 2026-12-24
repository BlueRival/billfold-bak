import { z } from 'zod';
import type { ConnectorAuth } from '../../src/contract/auth';
import type { AuthContext } from '../../src/contract/context';
import type { Adapter, Connector } from '../../src/contract/connector';
import type { HttpRequest } from '../../src/contract/http';
import { Credentials, Tenant } from '../../src/model/credentials';
import { createError } from '../../src/model/errors';
import { listFields } from '../../src/model/fields';
import { ObjectType } from '../../src/model/operations';
import type {
  FieldCapability,
  ObjectCapabilities,
  Operation,
} from '../../src/model/operations';
import type { ConfigField, Options } from '../../src/model/options';
import type { RecordType } from '../../src/model/objects';
import { ConnectorId } from '../../src/model/primitives';
import { err, ok } from '../../src/model/result';
import type { Result } from '../../src/model/result';
import { capabilitiesOf } from '../../src/runtime/capabilities';
import { FakeClock } from '../../src/testkit/clock';
import { mockFetch } from '../../src/testkit/fetch';
import type { SentRequest } from '../../src/testkit/fetch';
import { mockLogger } from '../../src/testkit/logger';
import { adapterOf, classify } from './adapter';
import type { Product } from './adapter';
import { FakeBooks } from './books';
import { FakeHost } from './host';
import type { Target } from './host';
import type { Kept, Row } from './rows';
import { FakeServer } from './server';

type Entry = Omit<ObjectCapabilities, 'operations'>;
type Operations = Readonly<Partial<Record<RecordType, readonly Operation[]>>>;

/** What a product says of one type of record, where it is not what most say. */
interface Difference extends Partial<Omit<Entry, 'fields'>> {
  readonly fields?: Readonly<Record<string, Partial<FieldCapability>>>;
  /** The fields that the product does not have, with everything in them. */
  readonly without?: readonly string[];
}

const READ_ONLY = new Set(
  (
    'id version createdAt updatedAt status quantityOnHand lines.id subtotal ' +
    'taxTotal total balance unallocated'
  ).split(' '),
);
const READS: readonly Operation[] = ['list', 'get'];
const REMOVES: readonly Operation[] = ['delete', 'list_deleted'];
const CHANGES: readonly Operation[] = ['create', 'update', 'void', ...REMOVES];
const POSTED = new Set<ObjectType>([
  'invoice',
  'credit_note',
  'bill',
  'vendor_credit',
  'journal_entry',
]);

// A setup record is archived, or brought back, by an update of its status.
const ARCHIVED = new Set<ObjectType>(['account', 'contact', 'item']);

const isWithin = (field: string, parent: string): boolean =>
  field === parent || field.startsWith(`${parent}.`);

/** What a product can do with one type of record: everything that its operations allow. */
function entryOf(
  type: ObjectType,
  operations: readonly Operation[],
  { fields = {}, without = [], ...change }: Difference = {},
): Entry {
  const table = listFields(type).map((name): [string, FieldCapability] => {
    const read = !without.some(parent => isWithin(name, parent));
    const isWritten = read && !READ_ONLY.has(name);
    const isArchive = name === 'status' && ARCHIVED.has(type);
    const can = (
      operation: Operation,
      is = isWritten,
    ): 'optional' | 'unsupported' =>
      is && operations.includes(operation) ? 'optional' : 'unsupported';
    const update = can('update', isWritten || isArchive);
    const usual = { read, create: can('create'), update };
    return [name, { ...usual, ...fields[name] }];
  });
  return {
    fields: Object.fromEntries(table),
    createModes: POSTED.has(type) ? ['draft', 'posted'] : [],
    modifiedSince: 'reliable',
    optimisticConcurrency: operations.includes('update'),
    ...change,
  };
}

const typesOf = (operations: Operations): readonly RecordType[] =>
  ObjectType.exclude(['ledger_line']).options.filter(
    type => operations[type] !== undefined,
  );

function entriesOf(
  operations: Operations,
  differences: Readonly<Partial<Record<RecordType, Difference>>> = {},
): Product['capabilities']['objects'] {
  return Object.fromEntries(
    typesOf(operations).map(type => [
      type,
      entryOf(type, operations[type] ?? [], differences[type]),
    ]),
  );
}

const Token = z.object({
  access: z.string(),
  refresh: z.string(),
  seconds: z.number(),
});
const Companies = z.array(
  z.object({
    tenantId: z.string(),
    name: z.string(),
    versions: z.array(z.string()),
  }),
);

async function readCompanies(
  { http }: Pick<AuthContext, 'http'>,
  host: string,
  authorization?: string,
): Promise<Result<z.infer<typeof Companies>>> {
  const request: HttpRequest = {
    method: 'GET',
    url: `${host}/companies`,
    operation: 'company.list',
    retrySafe: true,
    ...(authorization === undefined
      ? {}
      : { auth: 'none', headers: { authorization } }),
  };
  const answer = await http.json(request, Companies);
  return answer.ok ? ok(answer.value.value) : answer;
}

/** Signs in to a fake accounting system. */
function authOf(host: string): ConnectorAuth {
  const readToken = async (
    { http, clock }: AuthContext,
    value: Readonly<Record<string, string>>,
  ): Promise<Result<Credentials>> => {
    const request: HttpRequest = {
      method: 'POST',
      url: `${host}/oauth/token`,
      body: { kind: 'form', value },
      operation: 'sign_in',
      retrySafe: false,
      auth: 'none',
    };
    const answer = await http.json(request, Token);
    if (!answer.ok) {
      return answer;
    }
    const { access, refresh, seconds } = answer.value.value;
    const end = new Date(clock.now() + seconds * 1000).toISOString();
    return ok(
      Credentials.parse({
        accessToken: access,
        accessTokenExpiresAt: end,
        refreshToken: refresh,
        attributes: {},
      }),
    );
  };
  return {
    classify,
    signInUrl: ({ state, redirectUri }) =>
      `${host}/sign-in?${new URLSearchParams({ state, redirectUri }).toString()}`,
    exchange: async (ctx, { callbackParams: { code = '' } }) => {
      const credentials = await readToken(ctx, { code });
      if (!credentials.ok) {
        return credentials;
      }
      const token = `Bearer ${credentials.value.accessToken}`;
      const companies = await readCompanies(ctx, host, token);
      return companies.ok
        ? ok({
            credentials: credentials.value,
            tenants: companies.value.map(({ tenantId, name }) =>
              Tenant.parse({ tenantId, name, attributes: {} }),
            ),
          })
        : companies;
    },
    refresh: async (ctx, { refreshToken = '' }) =>
      await readToken(ctx, { refresh: refreshToken }),
  };
}

/** Names the options that are missing, and those that nobody asked for. */
function checkOptions(
  fields: readonly ConfigField[],
  options: Options,
): readonly { readonly path: string; readonly message: string }[] {
  const missing = fields.filter(
    ({ key, required }) => required && options[key] === undefined,
  );
  const extra = Object.keys(options).filter(
    name => !fields.some(({ key }) => key === name),
  );
  return [
    ...missing.map(({ key }) => ({ path: key, message: 'It is missing.' })),
    ...extra.map(path => ({ path, message: 'There is no such option.' })),
  ];
}

interface Maker {
  readonly id: string;
  readonly name: string;
  readonly host: string;
  readonly fields: readonly ConfigField[];
  readonly adapters: readonly [Adapter, ...Adapter[]];
}

function connectorOf({ id, name, host, fields, adapters }: Maker): Connector {
  return {
    manifest: { id: ConnectorId.parse(id), name, pkce: false },
    configFields: fields,
    configure: options => {
      const issues = checkOptions(fields, options);
      return issues.length > 0
        ? err(createError('config_invalid', { issues }))
        : ok({
            auth: authOf(host),
            adapters,
            inspect: async ctx => {
              const found = await readCompanies(ctx, host);
              if (!found.ok) {
                return found;
              }
              const versions = found.value.flatMap(one => one.versions);
              const adapter = adapters.find(one => versions.includes(one.id));
              return adapter === undefined
                ? err(createError('unavailable'))
                : ok({
                    adapterId: adapter.id,
                    capabilities: capabilitiesOf(adapter),
                  });
            },
          });
    },
  };
}

/** One fake accounting system, the company in it, and a host that can reach it. */
export interface FakeSystem {
  readonly clock: FakeClock;
  readonly server: FakeServer;
  readonly host: FakeHost;
  readonly target: Target;
  readonly sent: readonly SentRequest[];
  /** The id of each record that was there from the start, by a short name. */
  readonly ids: Readonly<Record<SeedName, string>>;
}

type SeedName =
  | ('bank' | 'income' | 'expense' | 'receivable' | 'payable' | 'stock')
  | ('archived' | 'tax' | 'department' | 'sales');

interface Setting {
  readonly connector: Connector;
  readonly options: Options;
  readonly company: Row & { readonly tenantId: string };
  readonly hidden?: readonly string[];
}

/** Puts in what every company has before anyone uses it. */
function seed(books: FakeBooks): FakeSystem['ids'] {
  const add = (type: RecordType, fields: Row): Kept => {
    const made = books.create(type, fields);
    if (typeof made === 'string') {
      throw new Error(made);
    }
    return made;
  };
  const account = (name: string, type: string): string =>
    add('account', { name, type }).id;
  const archived = add('account', { name: 'Old', type: 'bank' });
  books.archive({ type: 'account', id: archived.id });
  const tax = { name: 'Sales tax', code: 'T8', ratePercent: '8' };
  const department = add('tracking_category', {
    name: 'Department',
    kind: 'department',
  }).id;
  const income = account('Sales', 'income');
  add('item', {
    name: 'Service',
    type: 'service',
    sales: { unitPrice: '10', accountId: income },
  });
  // This item names no account to sell it on, and the mock refuses a line of it.
  add('item', {
    name: 'Voucher',
    type: 'service',
    sales: { unitPrice: '10' },
  });
  // The newest item is counted, and the mock refuses a line of it.
  add('item', {
    name: 'Stock',
    type: 'inventory',
    sales: { unitPrice: '10', accountId: income },
    quantityOnHand: '5',
  });
  return {
    bank: account('Checking', 'bank'),
    income,
    expense: account('Office', 'expense'),
    receivable: account('Receivable', 'accounts_receivable'),
    payable: account('Payable', 'accounts_payable'),
    stock: account('Stock', 'inventory'),
    archived: archived.id,
    tax: add('tax_rate', { ...tax, appliesTo: ['sales', 'purchases'] }).id,
    department,
    sales: add('tracking_option', { categoryId: department, name: 'East' }).id,
  };
}

function systemOf({ connector, options, ...rest }: Setting): FakeSystem {
  const clock = new FakeClock();
  const books = new FakeBooks(clock);
  const ids = seed(books);
  const server = new FakeServer({ books, ...rest });
  const { fetch, sent } = mockFetch(server.answer);
  const target = { connector, options, fetch, clock, logger: mockLogger() };
  return { clock, server, host: new FakeHost(target), target, sent, ids };
}

const FULL: Operations = {
  tax_rate: READS,
  tracking_category: READS,
  tracking_option: READS,
  account: [...READS, 'create', 'update', ...REMOVES],
  contact: [...READS, 'create', 'update', ...REMOVES],
  item: [...READS, 'create', 'update', ...REMOVES],
  invoice: [...READS, ...CHANGES],
  bill: [...READS, ...CHANGES],
  credit_note: [...READS, ...CHANGES],
  vendor_credit: [...READS, ...CHANGES],
  journal_entry: [...READS, ...CHANGES],
  payment: [...READS, 'create', 'void', ...REMOVES],
  bill_payment: [...READS, 'create', 'void', ...REMOVES],
};

const ACCRUAL = { basis: ['accrual'] } as const;

const COMPANY = {
  homeCurrency: 'USD',
  countryCode: 'US',
  fiscalYearStartMonth: 1,
  fiscalYearStartDay: 1,
};

/** A product that can do everything, with two versions of its API. */
export function fullBooks(): FakeSystem {
  return everything({});
}

// A new contact has no role: it takes its roles from the documents it is on.
const NO_ROLE = {
  read: true,
  create: 'required',
  update: 'unsupported',
  values: ['false'],
} as const;

/** The same product, where a contact cannot be given a role. */
export function rolesFromDocuments(): FakeSystem {
  return everything({
    contact: { fields: { isCustomer: NO_ROLE, isVendor: NO_ROLE } },
  });
}

/** The same product, where a credit note takes its allocations only when it is created. */
export function allocatedOnCreate(): FakeSystem {
  const fields = listFields('credit_note')
    .filter(name => isWithin(name, 'allocations'))
    .map(name => [name, { update: 'unsupported' }] as const);
  return everything({ credit_note: { fields: Object.fromEntries(fields) } });
}

/** The same product, where a payment must say what it pays. */
export function allocatedPayments(): FakeSystem {
  const needed = { fields: { allocations: { create: 'required' } } } as const;
  return everything({ payment: needed, bill_payment: needed });
}

function everything(
  differences: Readonly<Partial<Record<RecordType, Difference>>>,
): FakeSystem {
  const host = 'https://api.full-books.test';
  const product = {
    host,
    operations: FULL,
    hasLedger: true,
    capabilities: {
      contactRoles: 'combined',
      currencies: 'any',
      objects: {
        ...entriesOf(FULL, differences),
        ledger_line: entryOf('ledger_line', ['list']),
      },
      reports: {
        trial_balance: ACCRUAL,
        profit_and_loss: ACCRUAL,
        balance_sheet: ACCRUAL,
        general_ledger: ACCRUAL,
        aged_receivables: ACCRUAL,
        aged_payables: ACCRUAL,
      },
    },
  } as const;
  return systemOf({
    connector: connectorOf({
      id: 'full-books',
      name: 'Full Books',
      host,
      fields: [
        { key: 'clientId', label: 'Client id', kind: 'text', required: true },
        { key: 'secret', label: 'Secret', kind: 'secret', required: true },
      ],
      adapters: [
        adapterOf({ ...product, version: 'v2' }),
        adapterOf({ ...product, version: 'v1' }),
      ],
    }),
    options: { clientId: 'app-1', secret: 'hidden-1' },
    company: { ...COMPANY, tenantId: 'co-1', name: 'Ada and Sons' },
  });
}

const WRITE = { read: true, create: 'optional', update: 'optional' } as const;
const NO_WRITE = {
  ...WRITE,
  create: 'unsupported',
  update: 'unsupported',
} as const;

const SMALL: Operations = {
  account: READS,
  contact: [...READS, 'create', 'update'],
  item: READS,
  invoice: [...READS, 'create', 'void'],
};

/** A product that can do little, with one version of its API. */
export function smallBooks(): FakeSystem {
  const host = 'https://small-books.test';
  const none = { modifiedSince: 'none', optimisticConcurrency: false } as const;
  const objects = entriesOf(SMALL, {
    account: { ...none, without: ['version', 'taxRateId'] },
    contact: {
      ...none,
      without: ['version', 'accountNumber'],
      fields: {
        name: { maxLength: 24 },
        isCustomer: { update: 'unsupported' },
        isVendor: { update: 'unsupported' },
      },
      cases: [
        { when: { isCustomer: true }, fields: { website: NO_WRITE } },
        {
          when: { isVendor: true },
          fields: { 'addresses.kind': { ...WRITE, values: ['billing'] } },
        },
      ],
    },
    invoice: {
      ...none,
      createModes: ['posted'],
      // A line names what it is for by its item only.
      without: [
        'version',
        'lines.tracking',
        'lines.taxRateId',
        'lines.accountId',
      ],
      fields: {
        dueDate: { create: 'required' },
        'lines.itemId': { create: 'required' },
        taxMode: { values: ['exclusive', 'none'] },
      },
    },
  });
  return systemOf({
    connector: connectorOf({
      id: 'small-books',
      name: 'Small Books',
      host,
      fields: [{ key: 'key', label: 'Key', kind: 'secret', required: true }],
      adapters: [
        adapterOf({
          host,
          version: 'v1',
          operations: SMALL,
          hasLedger: false,
          capabilities: {
            contactRoles: 'separate',
            currencies: 'home_only',
            objects,
            reports: {},
          },
        }),
      ],
    }),
    options: { key: 'hidden-2' },
    company: {
      ...COMPANY,
      tenantId: 'shop',
      name: 'Corner Shop',
      // Another home currency than the other system, so foreign is not always the same.
      homeCurrency: 'EUR',
      countryCode: 'IE',
    },
    hidden: ['version'],
  });
}
