import { describe, expect, it } from 'vitest';
import type { Clock } from '../../../src/contract/clock';
import type { CompanyInfo } from '../../../src/model/company';
import type { Contact } from '../../../src/model/contacts';
import type { Invoice } from '../../../src/model/documents';
import { createError } from '../../../src/model/errors';
import type { Capabilities } from '../../../src/model/operations';
import { err, ok } from '../../../src/model/result';
import type { Result } from '../../../src/model/result';
import { createReports } from '../../../src/runtime/reports';
import type { ReportSources } from '../../../src/runtime/reports';
import { accounts, company, day, id, lines } from '../reports/books';

const ALL = {
  trial_balance: { basis: ['accrual'] },
  profit_and_loss: { basis: ['accrual', 'cash'] },
  balance_sheet: { basis: ['accrual'] },
  general_ledger: { basis: ['accrual'] },
  aged_receivables: { basis: ['accrual'] },
  aged_payables: { basis: ['accrual'] },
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

interface Asked {
  readonly ledger: { readonly from: string; readonly to: string }[];
  readonly lists: string[];
}

interface Setup {
  readonly company?: Result<CompanyInfo>;
  readonly fail?: 'accounts' | 'contacts' | 'invoices' | 'ledger';
  readonly reports?: Capabilities['reports'];
  readonly now?: string;
}

interface Recorder {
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

function sourcesFor(setup: Setup, asked: Recorder): ReportSources {
  const failed = err(createError('unavailable'));
  return {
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
    ledgerLines: {
      all: query => {
        asked.ledger({ from: query.from, to: query.to });
        return yieldAll(setup.fail === 'ledger' ? [failed] : lines.map(ok));
      },
    },
  };
}

function reportsFor(setup: Setup = {}) {
  const asked: Asked = { ledger: [], lists: [] };
  const record: Recorder = {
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
    expect(asked.ledger).toEqual([]);
  });

  it('checks the request before it reads anything', async () => {
    const { reports, asked } = reportsFor();
    const result = await reports.trialBalance({
      asOf: '31/12/2026',
      basis: 'accrual',
    });
    expect(codeOf(result)).toBe('validation_failed');
    expect(asked).toEqual({ ledger: [], lists: [] });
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
    expect(
      codeOf(
        await reportsFor({ fail: 'contacts' }).reports.agedReceivables(today),
      ),
    ).toBe('unavailable');
  });

  it('ages invoices for receivables and bills for payables, with the names of the contacts', async () => {
    const { reports, asked } = reportsFor();
    const owed = await reports.agedReceivables({ asOf: '2026-12-31' });
    const owing = await reports.agedPayables({ asOf: '2026-12-31' });
    expect(owed.ok && owed.value.contacts).toEqual([
      {
        contactId: 'ada',
        contactName: 'Ada',
        amounts: [0, 700, 0, 0, 0],
        total: 700,
      },
    ]);
    expect(owing.ok && owing.value.kind).toBe('aged_payables');
    expect(owing.ok && owing.value.totals).toEqual([0, 900, 0, 0, 0]);
    expect(asked.lists).toEqual([
      'invoices:false',
      'contacts:true',
      'bills:false',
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
