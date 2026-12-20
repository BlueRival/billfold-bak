import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { ConnectorAuth } from '../../src/contract/auth';
import type { Adapter } from '../../src/contract/connector';
import type { CallContext } from '../../src/contract/context';
import type { UpdateCredentials } from '../../src/contract/update-credentials';
import { CompanyInfo } from '../../src/model/company';
import { CredentialsPayload } from '../../src/model/credentials';
import type { Credentials } from '../../src/model/credentials';
import { createError } from '../../src/model/errors';
import type { LimitRule, SavedCredentials } from '../../src/model/options';
import { ConnectorId, Instant } from '../../src/model/primitives';
import { err, ok } from '../../src/model/result';
import { BillfoldUsageError } from '../../src/model/usage-error';
import { capabilitiesOf } from '../../src/runtime/capabilities';
import { connect } from '../../src/runtime/connect';
import type { ConnectArguments } from '../../src/runtime/connect';
import { packCredentials } from '../../src/runtime/credentials';
import { createMemoryLimiter } from '../../src/runtime/limiter';
import { FakeClock } from '../../src/testkit/clock';
import { mockFetch } from '../../src/testkit/fetch';
import type { Answer } from '../../src/testkit/fetch';
import { mockLogger } from '../../src/testkit/logger';
import { fakeAdapter, fakeConnector } from '../unit/runtime/fake-connector';

const ACME = CompanyInfo.parse({
  tenantId: 'acme',
  name: 'Acme',
  homeCurrency: 'USD',
  fiscalYearStartMonth: 1,
  fiscalYearStartDay: 1,
});
const SOON = '2026-01-01T00:01:00Z';
const LATER = Instant.parse('2026-01-01T01:00:00Z');
const RATE: LimitRule = {
  kind: 'rate',
  scope: 'tenant',
  limit: 1,
  windowMs: 5000,
};

const save = (
  accessToken: string,
  accessTokenExpiresAt: string,
): SavedCredentials =>
  packCredentials(
    CredentialsPayload.parse({
      layout: 1,
      connectorId: 'fake',
      grantId: 'grant-1',
      access: 'read_write',
      credentials: { accessToken, accessTokenExpiresAt, attributes: {} },
      tenants: [{ tenantId: 'acme', attributes: {} }],
    }),
  );

const classify = ({ status }: { readonly status: number }) =>
  status === 200
    ? ({ kind: 'ok' } as const)
    : ({ kind: 'error', code: 'auth_required' } as const);

/** Reads the company with one request, which carries the access token. */
const readCompany = async ({ http }: CallContext) => {
  const url = 'https://books.test/company';
  const operation = 'company.get';
  const answer = await http.text(
    { method: 'GET', url, operation, retrySafe: true },
    classify,
  );
  return answer.ok ? ok(ACME) : answer;
};

/** Asks the vendor for the next token. */
const refresh: ConnectorAuth['refresh'] = async ({ http }, old) => {
  const url = 'https://books.test/token';
  const operation = 'sign_in';
  const answer = await http.text(
    { method: 'POST', url, operation, retrySafe: false, auth: 'none' },
    classify,
  );
  return answer.ok
    ? ok({
        ...old,
        accessToken: answer.value.bodyText,
        accessTokenExpiresAt: LATER,
      })
    : answer;
};

const neverCalled = async () =>
  await Promise.resolve(err(createError('internal')));
const asCredentials = z.custom<Credentials>(() => true);
const asArguments = z.custom<ConnectArguments>(() => true);
const QUERY = { from: '2026-01-01', to: '2026-01-31' };

const ADA = { name: 'Ada', isCustomer: true, isVendor: false, addresses: [] };
const FIELD = { read: true, create: 'optional', update: 'optional' } as const;

/** An adapter that can create contacts, in the home currency only. */
const HOME_ONLY = fakeAdapter({
  company: { get: readCompany },
  capabilities: {
    ...fakeAdapter().capabilities,
    currencies: 'home_only',
    objects: {
      contact: {
        fields: {
          name: FIELD,
          isCustomer: FIELD,
          isVendor: FIELD,
          currency: FIELD,
        },
        createModes: [],
        modifiedSince: 'none',
        optimisticConcurrency: false,
      },
    },
  },
  objects: { contact: { create: neverCalled } },
});

interface Parts {
  readonly saved?: SavedCredentials;
  /** How the vendor answers when it is asked for a new token. */
  readonly renewal?: Answer;
  /** The access tokens that the vendor refuses. */
  readonly refused?: readonly string[];
  readonly adapter?: Adapter;
  readonly auth?: Partial<ConnectorAuth>;
  /** The vendor never answers what it is asked, apart from tokens. */
  readonly silent?: boolean;
}

/** A host with one saved text and a lock on it, and a vendor that counts what it is asked. */
function setup({
  saved = save('token-1', LATER),
  renewal = { body: 'token-2' },
  refused = [],
  adapter = fakeAdapter({ company: { get: readCompany } }),
  auth = {},
  silent = false,
}: Parts = {}) {
  const clock = new FakeClock();
  const logger = mockLogger();
  const host = { saved, down: false };
  const tokens: (string | undefined)[] = [];
  const { fetch, sent } = mockFetch(({ url, headers }) => {
    if (url.endsWith('/token')) {
      return renewal;
    }
    const token = headers['authorization']?.replace('Bearer ', '');
    tokens.push(token);
    if (silent) {
      return 'silence';
    }
    return { status: refused.some(one => one === token) ? 401 : 200 };
  });
  // The host's lock: each update waits for the end of the one before it.
  let last = Promise.resolve(saved);
  const updateCredentials: UpdateCredentials = async change => {
    if (host.down) {
      throw new Error('the database is down');
    }
    last = last.then(async () => {
      host.saved = await change(host.saved);
      return host.saved;
    });
    return await last;
  };
  const connector = fakeConnector({
    auth: { refresh, ...auth },
    adapters: [adapter],
    inspect: async () =>
      await Promise.resolve(
        ok({ adapterId: adapter.id, capabilities: capabilitiesOf(adapter) }),
      ),
  });
  const args: ConnectArguments = {
    connector,
    options: {},
    credentials: saved,
    companyId: 'acme',
    updateCredentials,
    clock,
    logger,
    fetch,
  };
  const open = async (change: Partial<ConnectArguments> = {}) => {
    const opened = await clock.run(connect({ ...args, ...change }));
    if (!opened.ok) {
      throw new Error(opened.error.code);
    }
    return opened.value;
  };
  const renewals = () => sent.filter(({ url }) => url.endsWith('/token'));
  return { args, clock, logger, host, tokens, renewals, open };
}

const failure = (code: string): object => ({ ok: false, error: { code } });

describe('connect', () => {
  it('gives a handle to the company', async () => {
    const { open, tokens, renewals } = setup();
    const books = await open();
    expect(await books.company.get()).toStrictEqual(ok(ACME));
    expect(books.capabilities()).toMatchObject({ currencies: 'any' });
    expect(tokens).toEqual(['token-1']);
    expect(renewals()).toEqual([]);
  });

  it('gives each type of record under its name', async () => {
    const { open } = setup();
    const books = { ...(await open()) };
    const asked = Object.entries(books).map(async ([name, part]) => {
      const answer = 'list' in part ? await part.list(QUERY) : ok('');
      return [name, answer.ok ? undefined : answer.error.operation];
    });
    expect(Object.fromEntries(await Promise.all(asked))).toEqual({
      company: undefined,
      capabilities: undefined,
      accounts: 'account.list',
      contacts: 'contact.list',
      items: 'item.list',
      taxRates: 'tax_rate.list',
      trackingCategories: 'tracking_category.list',
      trackingOptions: 'tracking_option.list',
      invoices: 'invoice.list',
      creditNotes: 'credit_note.list',
      payments: 'payment.list',
      bills: 'bill.list',
      vendorCredits: 'vendor_credit.list',
      billPayments: 'bill_payment.list',
      journalEntries: 'journal_entry.list',
      ledgerLines: 'ledger_line.list',
    });
  });

  it('refuses a company or a connector that was not signed in', async () => {
    const { args } = setup();
    expect(await connect({ ...args, companyId: 'globex' })).toStrictEqual(
      err(createError('not_found')),
    );
    const manifest = { id: ConnectorId.parse('other') };
    const connector = fakeConnector({ manifest });
    expect(await connect({ ...args, connector })).toStrictEqual(
      err(createError('auth_required')),
    );
  });

  it('says what is wrong with its arguments', async () => {
    const { args } = setup();
    const options = { key: 1 };
    expect(
      await connect(asArguments.parse({ ...args, options })),
    ).toMatchObject(failure('config_invalid'));
    const without = { ...args, updateCredentials: undefined };
    await expect(connect(asArguments.parse(without))).rejects.toThrow(
      BillfoldUsageError,
    );
    const connector = {};
    await expect(
      connect(asArguments.parse({ ...args, connector })),
    ).rejects.toThrow(BillfoldUsageError);
    const limits = [{ ...RATE, limit: 0 }];
    await expect(connect({ ...args, limits })).rejects.toThrow(
      BillfoldUsageError,
    );
    await expect(connect({ ...args, timeoutMs: 0 })).rejects.toThrow(
      BillfoldUsageError,
    );
  });

  it('waits for an answer as long as the host says', async () => {
    const { open, clock } = setup({ silent: true });
    const books = await open({ timeoutMs: 1000 });
    const start = clock.now();
    expect(await clock.run(books.company.get())).toMatchObject(
      failure('timeout'),
    );
    expect(clock.now() - start).toBeLessThan(30_000);
  });

  it('keeps the limits of the host, and shares a limiter', async () => {
    const { open, clock } = setup();
    const start = clock.now();
    const limiter = createMemoryLimiter(clock);
    const own = await open({ limits: [RATE] });
    const one = await open({ limits: [RATE], limiter });
    const other = await open({ limits: [RATE], limiter });
    await clock.run(
      Promise.all([own.company.get(), one.company.get(), other.company.get()]),
    );
    expect(clock.now() - start).toBe(RATE.windowMs);
  });

  it('reads the home currency once for all records', async () => {
    const { clock, host, open, tokens } = setup({
      adapter: HOME_ONLY,
      refused: ['token-1'],
    });
    const { contacts } = await open();
    const euro = { ...ADA, currency: 'EUR' };
    const create = async () => await clock.run(contacts.create(euro));
    host.down = true;
    expect(await create()).toMatchObject(failure('unavailable'));
    host.down = false;
    expect(await create()).toMatchObject(failure('unsupported'));
    expect(await create()).toMatchObject(failure('unsupported'));
    expect(tokens).toEqual(['token-1', 'token-1', 'token-2']);
  });
});

describe('the credentials of a handle', () => {
  it('are refreshed once for two calls at once', async () => {
    const { clock, host, open, renewals, tokens } = setup({
      refused: ['token-1'],
    });
    const books = await open();
    const both = Promise.all([books.company.get(), books.company.get()]);
    expect(await clock.run(both)).toStrictEqual([ok(ACME), ok(ACME)]);
    expect(renewals()).toHaveLength(1);
    expect(tokens).toEqual(['token-1', 'token-1', 'token-2', 'token-2']);
    expect(host.saved).toBe(save('token-2', LATER));
  });

  it('are refreshed once for two handles that share them', async () => {
    const { clock, open, renewals, tokens } = setup({
      saved: save('token-1', SOON),
    });
    const [one, other] = await Promise.all([open(), open()]);
    await clock.run(Promise.all([one.company.get(), other.company.get()]));
    expect(renewals()).toHaveLength(1);
    expect(tokens).toEqual(['token-2', 'token-2']);
  });

  it('stay as they are when the vendor refuses', async () => {
    const saved = save('token-1', SOON);
    const { args, clock, host } = setup({ saved, renewal: { status: 400 } });
    expect(await clock.run(connect(args))).toMatchObject(
      failure('auth_required'),
    );
    expect(host.saved).toBe(saved);
  });

  it('stay as they are when the connector gives something else', async () => {
    const saved = save('token-1', SOON);
    const broken = asCredentials.parse({ accessToken: 1 });
    const { args, clock, host, logger } = setup({
      saved,
      auth: { refresh: async () => await Promise.resolve(ok(broken)) },
    });
    expect(await clock.run(connect(args))).toMatchObject(
      failure('response_invalid'),
    );
    expect(host.saved).toBe(saved);
    expect(logger.entries).toMatchObject([{ event: 'answer_invalid' }]);
  });

  it('are asked for again after the host failed to save them', async () => {
    const { clock, host, open } = setup({ refused: ['token-1'] });
    const books = await open();
    host.down = true;
    expect(await clock.run(books.company.get())).toMatchObject(
      failure('unavailable'),
    );
    host.down = false;
    expect(await clock.run(books.company.get())).toStrictEqual(ok(ACME));
  });
});
