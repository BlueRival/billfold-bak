import { describe, expect, it } from 'vitest';
import type { Clock } from '../../../src/contract/clock';
import type { CompanyInfo } from '../../../src/model/company';
import type { Contact } from '../../../src/model/contacts';
import type { CreditNote, Invoice } from '../../../src/model/documents';
import type { BillPayment } from '../../../src/model/payments';
import { createError } from '../../../src/model/errors';
import type { Capabilities } from '../../../src/model/operations';
import { err, ok } from '../../../src/model/result';
import type { Result } from '../../../src/model/result';
import { balancesOf } from '../../../src/reports/balances';
import { ledgerOf, until, within } from '../../../src/reports/ledger';
import type { LedgerLine } from '../../../src/model/journals';
import { createReports } from '../../../src/runtime/reports';
import type { NativeReader, ReportSources } from '../../../src/runtime/reports';
import { accounts, company, day, id, lines } from '../reports/books';

const ACCRUAL = { basis: ['accrual'], anyDay: true } as const;
const ALL = {
  trial_balance: ACCRUAL,
  profit_and_loss: { basis: ['accrual', 'cash'], anyDay: true },
  balance_sheet: ACCRUAL,
  general_ledger: ACCRUAL,
  aged_receivables: ACCRUAL,
  aged_payables: ACCRUAL,
} as const;

const capabilities = (reports: Capabilities['reports']): Capabilities => ({
  contactRoles: 'combined',
  currencies: 'any',
  objects: {},
  reports,
});

const clockAt = (iso: string): Clock => ({
  now: () => Date.parse(iso),
  sleep: async () => {},
});

async function* yieldAll<T>(
  items: readonly Result<T>[],
): AsyncGenerator<Result<T>, void, undefined> {
  for (const item of items) {
    yield await Promise.resolve(item);
  }
}

const contact = (key: string, name: string): Contact => ({
  id: id(key),
  name,
  isCustomer: true,
  isVendor: true,
  addresses: [],
  status: 'active',
});

const document = (contactId: string, balance: number): Invoice => ({
  id: id(`d-${contactId}`),
  contactId: id(contactId),
  issueDate: day('2026-12-01'),
  dueDate: day('2026-12-01'),
  currency: company.homeCurrency,
  taxMode: 'none',
  status: 'open',
  lines: [],
  subtotal: balance,
  taxTotal: 0,
  total: balance,
  balance,
});

const creditFor = (contactId: string, balance: number): CreditNote => {
  const { dueDate: _, ...owed } = document(contactId, balance);
  return { ...owed, allocations: [] };
};

const paymentFor = (contactId: string, unallocated: number): BillPayment => ({
  id: id(`p-${contactId}`),
  contactId: id(contactId),
  date: day('2026-12-01'),
  currency: company.homeCurrency,
  amount: unallocated,
  status: 'posted',
  unallocated,
  allocations: [],
});

interface Asked {
  readonly ledger: { readonly from: string; readonly to: string }[];
  readonly lists: string[];
  readonly native: string[];
}

interface Setup {
  readonly native?: Partial<NativeReader>;
  readonly company?: Result<CompanyInfo>;
  readonly fail?:
    | 'accounts'
    | 'contacts'
    | 'invoices'
    | 'creditNotes'
    | 'payments'
    | 'ledger';
  readonly reports?: Capabilities['reports'];
  readonly now?: string;
}

interface Recorder {
  readonly native: (text: string) => void;
  readonly list: (text: string) => void;
  readonly ledger: (period: {
    readonly from: string;
    readonly to: string;
  }) => void;
}

const listed =
  <T>(record: Recorder, name: string, items: readonly Result<T>[]) =>
  (query?: { readonly includeArchived?: boolean }) => {
    record.list(`${name}:${String(query?.includeArchived ?? false)}`);
    return yieldAll(items);
  };

const none = async () => await Promise.resolve(ok(undefined));

function nativeFor(setup: Setup, asked: Recorder): NativeReader {
  const {
    trial_balance,
    profit_and_loss,
    balance_sheet,
    aged_receivables,
    aged_payables,
  } = setup.native ?? {};
  return {
    aged_receivables: async request => {
      asked.native(`aged_receivables:${request.asOf}`);
      return await (aged_receivables ?? none)(request);
    },
    aged_payables: async request => {
      asked.native(`aged_payables:${request.asOf}`);
      return await (aged_payables ?? none)(request);
    },
    trial_balance: async request => {
      asked.native(`trial_balance:${request.basis}:${request.fiscalYearStart}`);
      return await (trial_balance ?? none)(request);
    },
    profit_and_loss: async request => {
      asked.native(`profit_and_loss:${request.basis}`);
      return await (profit_and_loss ?? none)(request);
    },
    balance_sheet: async request => {
      asked.native(`balance_sheet:${request.basis}:${request.fiscalYearStart}`);
      return await (balance_sheet ?? none)(request);
    },
  };
}

function sourcesFor(setup: Setup, asked: Recorder): ReportSources {
  const failed = err(createError('unavailable'));
  return {
    native: nativeFor(setup, asked),
    company: async () => await Promise.resolve(setup.company ?? ok(company)),
    accounts: {
      all: listed(
        asked,
        'accounts',
        setup.fail === 'accounts' ? [failed] : accounts.map(ok),
      ),
    },
    contacts: {
      all: listed(
        asked,
        'contacts',
        setup.fail === 'contacts'
          ? [failed]
          : [ok(contact('ada', 'Ada')), ok(contact('bob', 'Bob'))],
      ),
    },
    invoices: {
      all: listed(
        asked,
        'invoices',
        setup.fail === 'invoices' ? [failed] : [ok(document('ada', 700))],
      ),
    },
    bills: { all: listed(asked, 'bills', [ok(document('bob', 900))]) },
    creditNotes: {
      all: listed(
        asked,
        'creditNotes',
        setup.fail === 'creditNotes' ? [failed] : [ok(creditFor('ada', 200))],
      ),
    },
    payments: {
      all: listed(asked, 'payments', setup.fail === 'payments' ? [failed] : []),
    },
    vendorCredits: { all: listed(asked, 'vendorCredits', []) },
    billPayments: {
      all: listed(asked, 'billPayments', [ok(paymentFor('bob', 100))]),
    },
    ledgerLines: {
      all: query => {
        asked.ledger({ from: query.from, to: query.to });
        return yieldAll(setup.fail === 'ledger' ? [failed] : lines.map(ok));
      },
    },
  };
}

function reportsFor(setup: Setup = {}) {
  const asked: Asked = { ledger: [], lists: [], native: [] };
  const record: Recorder = {
    native: text => {
      asked.native.push(text);
    },
    list: text => {
      asked.lists.push(text);
    },
    ledger: period => {
      asked.ledger.push(period);
    },
  };
  const reports = createReports(sourcesFor(setup, record), {
    capabilities: capabilities(setup.reports ?? ALL),
    clock: clockAt(setup.now ?? '2026-12-31T12:00:00Z'),
  });
  return { reports, asked };
}

const codeOf = <T>(result: Result<T>): string =>
  result.ok ? 'ok' : result.error.code;

describe('the reports of a connection', () => {
  it('computes the trial balance from the whole chart and every line to the day', async () => {
    const { reports, asked } = reportsFor();
    const result = await reports.trialBalance({
      asOf: '2026-12-31',
      basis: 'accrual',
    });
    expect(
      result.ok && [result.value.totalDebit, result.value.totalCredit],
    ).toEqual([181000, 181000]);
    expect(asked.lists).toEqual(['accounts:true']);
    expect(asked.ledger).toEqual([{ from: '1900-01-01', to: '2026-12-31' }]);
  });

  it('reads only the period for profit and loss', async () => {
    const { reports, asked } = reportsFor();
    const result = await reports.profitAndLoss({
      from: '2026-07-01',
      to: '2026-12-31',
      basis: 'accrual',
    });
    expect(result.ok && result.value.netIncome).toEqual([30500]);
    expect(asked.ledger).toEqual([{ from: '2026-07-01', to: '2026-12-31' }]);
  });

  it('computes the balance sheet and the general ledger', async () => {
    const { reports } = reportsFor();
    const sheet = await reports.balanceSheet({
      asOf: '2026-12-31',
      basis: 'accrual',
    });
    const ledger = await reports.generalLedger({
      from: '2026-07-01',
      to: '2026-12-31',
      accountIds: ['bank'],
    });
    expect(sheet.ok && sheet.value.totalAssets).toEqual([150500]);
    expect(ledger.ok && ledger.value.accounts.map(one => one.closing)).toEqual([
      100500,
    ]);
  });

  it('refuses a report or a basis that is not listed, and cash, which it cannot compute', async () => {
    const { reports, asked } = reportsFor({
      reports: { trial_balance: ALL.trial_balance },
    });
    const cash = await reportsFor().reports.profitAndLoss({
      from: '2026-07-01',
      to: '2026-12-31',
      basis: 'cash',
    });
    expect(codeOf(cash)).toBe('unsupported');
    expect(
      codeOf(
        await reports.balanceSheet({ asOf: '2026-12-31', basis: 'accrual' }),
      ),
    ).toBe('unsupported');
    expect(
      codeOf(await reports.trialBalance({ asOf: '2026-12-31', basis: 'cash' })),
    ).toBe('unsupported');
    expect(
      codeOf(
        await reports.generalLedger({ from: '2026-07-01', to: '2026-12-31' }),
      ),
    ).toBe('unsupported');
    expect(asked.ledger).toEqual([]);
  });

  it('checks the request before it reads anything', async () => {
    const { reports, asked } = reportsFor();
    const result = await reports.trialBalance({
      asOf: '31/12/2026',
      basis: 'accrual',
    });
    expect(codeOf(result)).toBe('validation_failed');
    expect(asked).toEqual({ ledger: [], lists: [], native: [] });
  });

  it('gives back the first failure of what it reads', async () => {
    const refused = err(createError('auth_required'));
    expect(
      codeOf(
        await reportsFor({ company: refused }).reports.trialBalance({
          asOf: '2026-12-31',
          basis: 'accrual',
        }),
      ),
    ).toBe('auth_required');
    expect(
      codeOf(
        await reportsFor({ fail: 'accounts' }).reports.trialBalance({
          asOf: '2026-12-31',
          basis: 'accrual',
        }),
      ),
    ).toBe('unavailable');
    expect(
      codeOf(
        await reportsFor({ fail: 'ledger' }).reports.balanceSheet({
          asOf: '2026-12-31',
          basis: 'accrual',
        }),
      ),
    ).toBe('unavailable');
  });

  it('gives back the first failure when it ages', async () => {
    const today = { asOf: '2026-12-31' };
    const refused = err(createError('auth_required'));
    const unlisted = reportsFor({
      reports: { aged_payables: ALL.aged_payables },
    });
    expect(codeOf(await unlisted.reports.agedReceivables(today))).toBe(
      'unsupported',
    );
    expect(unlisted.asked.lists).toEqual([]);
    expect(
      codeOf(
        await reportsFor({ company: refused }).reports.agedPayables(today),
      ),
    ).toBe('auth_required');
    const failing = reportsFor({ fail: 'invoices' });
    expect(codeOf(await failing.reports.agedReceivables(today))).toBe(
      'unavailable',
    );
    expect(failing.asked.lists).toEqual(['invoices:false']);
    const lists = ['creditNotes', 'payments'] as const;
    const later = await Promise.all(
      lists.map(async fail =>
        codeOf(await reportsFor({ fail }).reports.agedReceivables(today)),
      ),
    );
    expect(later).toEqual(['unavailable', 'unavailable']);
    expect(
      codeOf(
        await reportsFor({ fail: 'contacts' }).reports.agedReceivables(today),
      ),
    ).toBe('unavailable');
  });

  it('ages invoices, credit notes and payments for receivables, and bills, vendor credits and bill payments for payables', async () => {
    const { reports, asked } = reportsFor();
    const owed = await reports.agedReceivables({ asOf: '2026-12-31' });
    const owing = await reports.agedPayables({ asOf: '2026-12-31' });
    expect(owed.ok && owed.value.contacts).toEqual([
      {
        contactId: 'ada',
        contactName: 'Ada',
        amounts: [0, 500, 0, 0, 0],
        total: 500,
      },
    ]);
    expect(owing.ok && owing.value.kind).toBe('aged_payables');
    expect(owing.ok && owing.value.totals).toEqual([0, 800, 0, 0, 0]);
    expect(asked.lists).toEqual([
      'invoices:false',
      'creditNotes:false',
      'payments:false',
      'contacts:true',
      'bills:false',
      'vendorCredits:false',
      'billPayments:false',
      'contacts:true',
    ]);
  });

  it('ages only as of today in the time zone of the company', async () => {
    const late = '2026-12-31T20:00:00Z';
    const east = ok({ ...company, timeZone: 'Pacific/Auckland' });
    const nowhere = ok({ ...company, timeZone: 'Not/AZone' });
    const ask = { asOf: '2027-01-01' };
    expect(
      codeOf(
        await reportsFor().reports.agedReceivables({ asOf: '2026-12-30' }),
      ),
    ).toBe('unsupported');
    expect(
      codeOf(
        await reportsFor({ company: east, now: late }).reports.agedReceivables(
          ask,
        ),
      ),
    ).toBe('ok');
    expect(
      codeOf(
        await reportsFor({
          company: nowhere,
          now: late,
        }).reports.agedReceivables(ask),
      ),
    ).toBe('unsupported');
  });
});

const opened = ledgerOf({ company, accounts, lines });
if (!opened.ok) {
  throw new Error('The fixture does not make a ledger.');
}
const ledger = opened.value;

/** The balances the vendor would give for the lines that pass the test. */
const vendorBalances = (test: (line: LedgerLine) => boolean) =>
  [...balancesOf(ledger, test).amounts].map(([accountId, balance]) => ({
    accountId,
    balance,
  }));

const given =
  <T>(value: T) =>
  async () =>
    await Promise.resolve(ok(value));

const native: Partial<NativeReader> = {
  trial_balance: given({ balances: vendorBalances(until(day('2026-12-31'))) }),
  profit_and_loss: given({
    balances: vendorBalances(within(day('2026-07-01'), day('2026-12-31'))),
  }),
  balance_sheet: given({
    balances: vendorBalances(until(day('2026-12-31'))).filter(
      ({ accountId }) =>
        !['sales', 'cost', 'rent', 'interest', 'fees'].includes(accountId),
    ),
    retainedEarnings: 20000,
    currentYearEarnings: 30500,
  }),
};

describe('the reports a vendor computes', () => {
  const trial = { asOf: '2026-12-31', basis: 'accrual' } as const;
  const period = {
    from: '2026-07-01',
    to: '2026-12-31',
    basis: 'accrual',
  } as const;

  it('lays out what the vendor gives the same way as what core computes', async () => {
    const computed = reportsFor();
    const read = reportsFor({ native });
    expect(await read.reports.trialBalance(trial)).toEqual(
      await computed.reports.trialBalance(trial),
    );
    expect(await read.reports.profitAndLoss(period)).toEqual(
      await computed.reports.profitAndLoss(period),
    );
    expect(await read.reports.balanceSheet(trial)).toEqual(
      await computed.reports.balanceSheet(trial),
    );
    expect(read.asked.ledger).toEqual([]);
    expect(read.asked.native).toEqual([
      'trial_balance:accrual:2026-07-01',
      'profit_and_loss:accrual',
      'balance_sheet:accrual:2026-07-01',
    ]);
    expect(read.asked.lists).toEqual([
      'accounts:true',
      'accounts:true',
      'accounts:true',
    ]);
  });

  it('serves cash where the vendor computes it, and refuses it where core would have to', async () => {
    const cash = { ...period, basis: 'cash' } as const;
    const read = reportsFor({ native });
    const result = await read.reports.profitAndLoss(cash);
    expect(result.ok && result.value.basis).toBe('cash');
    expect(result.ok && result.value.netIncome).toEqual([30500]);
    const unlisted = reportsFor({
      native,
      reports: { trial_balance: ALL.trial_balance },
    });
    expect(
      codeOf(await unlisted.reports.trialBalance({ ...trial, basis: 'cash' })),
    ).toBe('unsupported');
    expect(unlisted.asked.native).toEqual([]);
  });

  it('refuses balances for an account that is not in the chart, or two for one account', async () => {
    const stray = reportsFor({
      native: {
        trial_balance: given({
          balances: [{ accountId: id('nowhere'), balance: 1 }],
        }),
      },
    });
    const twice = reportsFor({
      native: {
        trial_balance: given({
          balances: [
            { accountId: id('bank'), balance: 1 },
            { accountId: id('bank'), balance: -1 },
          ],
        }),
      },
    });
    expect(codeOf(await stray.reports.trialBalance(trial))).toBe(
      'response_invalid',
    );
    expect(codeOf(await twice.reports.trialBalance(trial))).toBe(
      'response_invalid',
    );
  });

  it('lays out the aging the vendor gives the same way as what core computes, for any day', async () => {
    const today = { asOf: '2026-12-31' };
    const computed = reportsFor();
    const read = reportsFor({
      native: {
        aged_receivables: given({
          contacts: [
            { contactId: id('bob'), amounts: [0, 0, 0, 0, 0] },
            { contactId: id('ada'), amounts: [0, 500, 0, 0, 0] },
          ],
        }),
      },
    });
    expect(await read.reports.agedReceivables(today)).toEqual(
      await computed.reports.agedReceivables(today),
    );
    const earlier = await read.reports.agedReceivables({ asOf: '2026-06-30' });
    expect(earlier.ok && earlier.value.asOf).toBe('2026-06-30');
    expect(read.asked.native).toEqual([
      'aged_receivables:2026-12-31',
      'aged_receivables:2026-06-30',
    ]);
    expect(read.asked.lists).toEqual(['contacts:true', 'contacts:true']);
  });

  it('refuses aging for a contact not in the list, two rows for one contact, or other buckets', async () => {
    const today = { asOf: '2026-12-31' };
    const ada = { contactId: id('ada'), amounts: [0, 1, 0, 0, 0] };
    const cases = [
      [{ contactId: id('nobody'), amounts: [1, 0, 0, 0, 0] }],
      [ada, ada],
      [{ contactId: id('ada'), amounts: [1, 2, 3] }],
    ];
    const codes = await Promise.all(
      cases.map(async contacts =>
        codeOf(
          await reportsFor({
            native: { aged_payables: given({ contacts }) },
          }).reports.agedPayables(today),
        ),
      ),
    );
    expect(codes).toEqual([
      'response_invalid',
      'response_invalid',
      'response_invalid',
    ]);
  });

  it('gives back the failure of the vendor, the company or the contacts when the vendor ages', async () => {
    const today = { asOf: '2026-06-30' };
    const aging = { aged_receivables: given({ contacts: [] }) };
    const refused = reportsFor({
      native: {
        aged_receivables: async () =>
          await Promise.resolve(err(createError('rate_limited'))),
      },
    });
    const noCompany = reportsFor({
      native: aging,
      company: err(createError('auth_required')),
    });
    const noContacts = reportsFor({ native: aging, fail: 'contacts' });
    expect(codeOf(await refused.reports.agedReceivables(today))).toBe(
      'rate_limited',
    );
    expect(codeOf(await noCompany.reports.agedReceivables(today))).toBe(
      'auth_required',
    );
    expect(codeOf(await noContacts.reports.agedReceivables(today))).toBe(
      'unavailable',
    );
  });

  it('gives back the failure of the vendor or of the chart', async () => {
    const refused = reportsFor({
      native: {
        balance_sheet: async () =>
          await Promise.resolve(err(createError('rate_limited'))),
      },
    });
    const noChart = reportsFor({ native, fail: 'accounts' });
    expect(codeOf(await refused.reports.balanceSheet(trial))).toBe(
      'rate_limited',
    );
    expect(codeOf(await noChart.reports.profitAndLoss(period))).toBe(
      'unavailable',
    );
    expect(noChart.asked.native).toEqual([]);
    expect(
      codeOf(
        await noChart.reports.generalLedger({
          from: '2026-07-01',
          to: '2026-12-31',
        }),
      ),
    ).toBe('unavailable');
  });
});
