import { describe, expect, it } from 'vitest';
import type { Adapter, Connector } from '../../../src/contract/connector';
import { AdapterId } from '../../../src/model/credentials';
import { createError } from '../../../src/model/errors';
import { listFields } from '../../../src/model/fields';
import type {
  FieldCapability,
  ObjectCapabilities,
  ObjectType,
} from '../../../src/model/operations';
import type { ConfigField } from '../../../src/model/options';
import { err } from '../../../src/model/result';
import { checkConnector } from '../../../src/runtime/check-connector';
import { fakeAdapter, fakeConnector } from './fake-connector';

const refuse = async () => await Promise.resolve(err(createError('internal')));
const READ: FieldCapability = {
  read: true,
  create: 'unsupported',
  update: 'unsupported',
};

type Entry = Omit<ObjectCapabilities, 'operations'>;

const entry = (type: ObjectType, change: Partial<Entry> = {}): Entry => ({
  fields: Object.fromEntries(listFields(type).map(name => [name, READ])),
  createModes: [],
  modifiedSince: 'none',
  optimisticConcurrency: false,
  ...change,
});

/** An adapter with a table of these records and reports. */
const adapter = (
  objects: Adapter['capabilities']['objects'],
  change: Partial<Adapter> = {},
  reports: Adapter['capabilities']['reports'] = {},
): Adapter => {
  const { capabilities } = fakeAdapter();
  return fakeAdapter({
    capabilities: { ...capabilities, objects, reports },
    ...change,
  });
};

const paths = (connector: Connector): readonly string[] =>
  checkConnector(connector, {}).map(({ path }) => path);
const pathsOf = (...adapters: readonly [Adapter, ...Adapter[]]) =>
  paths(fakeConnector({ adapters }));

const KEY: ConfigField = {
  key: 'key',
  label: 'Key',
  kind: 'text',
  required: true,
};
const LIST = { list: refuse };
const ACCRUAL = { basis: ['accrual'] } as const;

describe('checkConnector', () => {
  it('finds nothing wrong with a sound connector', () => {
    const sound = adapter(
      {
        account: entry('account'),
        invoice: entry('invoice'),
        credit_note: entry('credit_note'),
        payment: entry('payment'),
        bill: entry('bill'),
        vendor_credit: entry('vendor_credit'),
        bill_payment: entry('bill_payment'),
        ledger_line: entry('ledger_line'),
        contact: entry('contact', { optimisticConcurrency: true }),
      },
      {
        ledger: LIST,
        objects: {
          account: LIST,
          invoice: LIST,
          credit_note: LIST,
          payment: LIST,
          bill: LIST,
          vendor_credit: LIST,
          bill_payment: LIST,
          contact: { ...LIST, update: refuse },
        },
      },
      {
        trial_balance: ACCRUAL,
        aged_receivables: ACCRUAL,
        aged_payables: ACCRUAL,
      },
    );
    expect(pathsOf(sound)).toEqual([]);
  });

  it('finds a wrong manifest', () => {
    expect(paths(fakeConnector({ manifest: { name: '' } }))).toEqual([
      'manifest.name',
    ]);
  });

  it('finds wrong settings', () => {
    const configFields: readonly ConfigField[] = [
      KEY,
      { ...KEY, label: '' },
      { ...KEY, key: 'region', kind: 'choice' },
      { ...KEY, key: 'plan', kind: 'choice', choices: [] },
    ];
    expect(paths({ ...fakeConnector({}), configFields })).toEqual([
      'configFields.1.label',
      'configFields.2.choices',
      'configFields.3.choices',
      'configFields.1.key',
    ]);
  });

  it('says why the connector refused the options', () => {
    const issues = [{ path: 'key', message: 'It is missing.' }];
    const connector: Connector = {
      ...fakeConnector({}),
      configure: () => err(createError('config_invalid', { issues })),
    };
    expect(checkConnector(connector, {})).toEqual([
      { path: 'options.key', message: 'It is missing.' },
    ]);
    const silent: Connector = {
      ...connector,
      configure: () => err(createError('config_invalid')),
    };
    expect(paths(silent)).toEqual(['options']);
  });

  it('finds two adapters with one id', () => {
    const id = AdapterId.parse('v2');
    expect(pathsOf(fakeAdapter(), fakeAdapter({ id }), fakeAdapter())).toEqual([
      'adapters.2.id',
    ]);
  });

  it('finds handlers without a table, and a table without handlers', () => {
    const one = adapter(
      { account: entry('account'), item: entry('item') },
      { objects: { account: {}, contact: LIST }, ledger: LIST },
    );
    expect(pathsOf(one)).toEqual([
      'adapters.0.capabilities.objects.account',
      'adapters.0.capabilities.objects.contact',
      'adapters.0.capabilities.objects.item',
      'adapters.0.capabilities.objects.ledger_line',
    ]);
  });

  it('finds a field that is missing, and one that does not exist', () => {
    const { name, ...fields } = entry('account').fields;
    const account = entry('account', { fields: { ...fields, colour: READ } });
    expect(name).toBe(READ);
    expect(
      pathsOf(adapter({ account }, { objects: { account: LIST } })),
    ).toEqual([
      'adapters.0.capabilities.objects.account.fields.name',
      'adapters.0.capabilities.objects.account.fields.colour',
    ]);
  });

  it('finds a case that names a field that does not exist', () => {
    const cases = [
      { when: { status: 'active' }, fields: { name: READ } },
      { when: { colour: 'red' }, fields: { size: READ } },
    ];
    const account = entry('account', { cases });
    expect(
      pathsOf(adapter({ account }, { objects: { account: LIST } })),
    ).toEqual([
      'adapters.0.capabilities.objects.account.cases.1.when.colour',
      'adapters.0.capabilities.objects.account.cases.1.fields.size',
    ]);
  });

  it('finds a field that goes with one that is not beside it', () => {
    const { fields } = entry('invoice');
    const pair = { ...READ, excludes: ['lines.amount', 'memo'] };
    const invoice = entry('invoice', {
      fields: {
        ...fields,
        'lines.itemId': pair,
        memo: { ...READ, needs: ['size'] },
      },
    });
    expect(
      pathsOf(adapter({ invoice }, { objects: { invoice: LIST } })),
    ).toEqual([
      'adapters.0.capabilities.objects.invoice.fields.memo.needs.0',
      'adapters.0.capabilities.objects.invoice.fields.lines.itemId.excludes.1',
    ]);
  });

  it('finds a check of versions where nothing can be updated', () => {
    const account = entry('account', { optimisticConcurrency: true });
    expect(
      pathsOf(adapter({ account }, { objects: { account: LIST } })),
    ).toEqual([
      'adapters.0.capabilities.objects.account.optimisticConcurrency',
    ]);
  });

  it('finds a report that nothing can make', () => {
    const reports = {
      balance_sheet: ACCRUAL,
      aged_receivables: ACCRUAL,
      aged_payables: ACCRUAL,
    };
    const objects = { account: entry('account'), bill: entry('bill') };
    const handlers = { account: LIST, bill: LIST };
    expect(pathsOf(adapter(objects, { objects: handlers }, reports))).toEqual([
      'adapters.0.capabilities.reports.balance_sheet',
      ...Array.from(
        { length: 4 },
        () => 'adapters.0.capabilities.reports.aged_receivables',
      ),
      ...Array.from(
        { length: 3 },
        () => 'adapters.0.capabilities.reports.aged_payables',
      ),
    ]);
  });

  it('needs only the chart for a report the vendor computes, and a handler for any other basis', () => {
    const objects = {
      account: entry('account'),
      ledger_line: entry('ledger_line'),
    };
    const reports = {
      balance_sheet: { basis: ['accrual', 'cash'] },
      trial_balance: { basis: ['cash'] },
    } as const;
    const vendor = adapter(
      objects,
      {
        objects: { account: LIST },
        ledger: LIST,
        reports: { balance_sheet: refuse },
      },
      reports,
    );
    expect(pathsOf(vendor)).toEqual([
      'adapters.0.capabilities.reports.trial_balance.basis.0',
    ]);
  });

  it('needs only the contact list for an aged report the vendor computes', () => {
    const reports = { aged_receivables: ACCRUAL, aged_payables: ACCRUAL };
    const vendor = adapter(
      { contact: entry('contact') },
      {
        objects: { contact: LIST },
        reports: { aged_receivables: refuse, aged_payables: refuse },
      },
      reports,
    );
    const noContacts = adapter(
      {},
      { reports: { aged_receivables: refuse } },
      { aged_receivables: ACCRUAL },
    );
    expect(pathsOf(vendor)).toEqual([]);
    expect(pathsOf(noContacts)).toEqual([
      'adapters.0.capabilities.reports.aged_receivables',
    ]);
  });

  it('finds a handler for a report that is not listed', () => {
    const objects = { account: entry('account') };
    const unlisted = adapter(objects, {
      objects: { account: LIST },
      reports: { profit_and_loss: refuse },
    });
    expect(pathsOf(unlisted)).toEqual(['adapters.0.reports.profit_and_loss']);
  });
});
