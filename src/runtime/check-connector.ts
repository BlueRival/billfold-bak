import { z } from 'zod';
import { ConnectorManifest } from '../contract/connector';
import type { Adapter, Connector } from '../contract/connector';
import { NativeReportKind } from '../contract/native-reports';
import { listFields } from '../model/fields';
import { ObjectType } from '../model/operations';
import type { ObjectCapabilities } from '../model/operations';
import { ConfigField } from '../model/options';
import type { Options } from '../model/options';
import { ReportKind } from '../model/reports';
import { operationsOf } from './capabilities';
import type { Issue } from './enforce';

type Faults = readonly Issue[];
type Entry = Omit<ObjectCapabilities, 'operations'>;

/** What core needs to make each report. */
const REPORT_NEEDS: Readonly<Record<ReportKind, readonly ObjectType[]>> = {
  trial_balance: ['account', 'ledger_line'],
  profit_and_loss: ['account', 'ledger_line'],
  balance_sheet: ['account', 'ledger_line'],
  general_ledger: ['account', 'ledger_line'],
  aged_receivables: ['invoice', 'contact'],
  aged_payables: ['bill', 'contact'],
};

/** What core needs to lay out a report that the vendor computes. */
const NATIVE_NEEDS: readonly ObjectType[] = ['account'];

const within = (parent: string, faults: Faults): Faults =>
  faults.map(({ path, message }) => ({
    path: path === '' ? parent : `${parent}.${path}`,
    message,
  }));

function checkSchema<T>(schema: z.ZodType<T>, value: T): Faults {
  const issues = schema.safeParse(value).error?.issues ?? [];
  return issues.map(({ path, message }) => ({ path: path.join('.'), message }));
}

/** Finds each one whose name an earlier one has. */
function findRepeated(names: readonly string[], field: string): Faults {
  return names.flatMap((name, index) =>
    names.indexOf(name) === index
      ? []
      : [
          {
            path: `${String(index)}.${field}`,
            message: `An earlier one has "${name}" too.`,
          },
        ],
  );
}

function checkConfigField(field: ConfigField): Faults {
  const { kind, choices = [] } = field;
  const isEmpty = kind === 'choice' && choices.length === 0;
  return [
    ...checkSchema(ConfigField, field),
    ...(isEmpty
      ? [{ path: 'choices', message: 'There is nothing to choose from.' }]
      : []),
  ];
}

function checkFields(type: ObjectType, fields: Entry['fields']): Faults {
  const all = listFields(type);
  const missing = all.filter(name => fields[name] === undefined);
  const extra = Object.keys(fields).filter(name => !all.includes(name));
  return [
    ...missing.map(path => ({ path, message: 'This field is missing.' })),
    ...extra.map(path => ({ path, message: 'The record has no such field.' })),
  ];
}

const parentOf = (field: string): string =>
  field.slice(0, Math.max(field.lastIndexOf('.'), 0));

/** The paths of a field's list of others that are not fields beside it. */
function checkOthers(
  all: readonly string[],
  name: string,
  [kind, others]: readonly [string, readonly string[]],
): readonly string[] {
  return others.flatMap((other, index) =>
    all.includes(other) && parentOf(other) === parentOf(name)
      ? []
      : [`${name}.${kind}.${String(index)}`],
  );
}

/** Each field that another goes with, and that is not a field beside it. */
function checkPairs(type: ObjectType, fields: Entry['fields']): Faults {
  const all = listFields(type);
  return Object.entries(fields)
    .flatMap(([name, { excludes = [], needs = [] }]) => [
      ...checkOthers(all, name, ['excludes', excludes]),
      ...checkOthers(all, name, ['needs', needs]),
    ])
    .map(path => ({ path, message: 'It is not a field beside this one.' }));
}

/** The fields a case names that the record does not have. */
function checkCases(type: ObjectType, cases: Entry['cases']): Faults {
  const all = listFields(type);
  return (cases ?? []).flatMap(({ when, fields }, index) =>
    [
      ...Object.keys(when).map(name => `when.${name}`),
      ...Object.keys(fields).map(name => `fields.${name}`),
    ]
      .filter(path => !all.includes(path.slice(path.indexOf('.') + 1)))
      .map(path => ({
        path: `cases.${String(index)}.${path}`,
        message: 'The record has no such field.',
      })),
  );
}

function checkObject(adapter: Adapter, type: ObjectType): Faults {
  const entry = adapter.capabilities.objects[type];
  const operations = operationsOf(adapter, type);
  if (entry === undefined) {
    return operations.length === 0
      ? []
      : [{ path: '', message: 'It has handlers, and is not declared.' }];
  }
  if (operations.length === 0) {
    return [{ path: '', message: 'It is declared, and has no handlers.' }];
  }
  const isUnused =
    entry.optimisticConcurrency && !operations.includes('update');
  return [
    ...within('fields', checkFields(type, entry.fields)),
    ...within('fields', checkPairs(type, entry.fields)),
    ...checkCases(type, entry.cases),
    ...(isUnused
      ? [{ path: 'optimisticConcurrency', message: 'There is no update.' }]
      : []),
  ];
}

/** Whether the adapter reads the report from its vendor. */
function isNative(adapter: Adapter, kind: ReportKind): boolean {
  const native = NativeReportKind.safeParse(kind);
  return native.success && adapter.reports?.[native.data] !== undefined;
}

function checkReport(adapter: Adapter, kind: ReportKind): Faults {
  const listed = adapter.capabilities.reports[kind];
  if (listed === undefined) {
    return [];
  }
  const native = isNative(adapter, kind);
  const needs = native ? NATIVE_NEEDS : REPORT_NEEDS[kind];
  const computedOnly = listed.basis.flatMap((basis, index) =>
    native || basis === 'accrual'
      ? []
      : [
          {
            path: `basis.${String(index)}`,
            message: `Core computes only "accrual". "${basis}" needs a handler in "reports".`,
          },
        ],
  );
  return [
    ...needs
      .filter(type => !operationsOf(adapter, type).includes('list'))
      .map(type => ({ path: '', message: `It needs a list of "${type}".` })),
    ...computedOnly,
  ];
}

/** Finds each handler for a report that the adapter does not list. */
function checkHandlers(adapter: Adapter): Faults {
  return Object.keys(adapter.reports ?? {})
    .filter(kind => !(kind in adapter.capabilities.reports))
    .map(kind => ({
      path: `reports.${kind}`,
      message: 'There is a handler for a report that is not listed.',
    }));
}

function checkAdapter(adapter: Adapter): Faults {
  return [
    ...within('capabilities', [
      ...ObjectType.options.flatMap(type =>
        within(`objects.${type}`, checkObject(adapter, type)),
      ),
      ...ReportKind.options.flatMap(kind =>
        within(`reports.${kind}`, checkReport(adapter, kind)),
      ),
    ]),
    ...checkHandlers(adapter),
  ];
}

function checkAdapters(connector: Connector, options: Options): Faults {
  const configured = connector.configure(options);
  if (!configured.ok) {
    const { issues, message } = configured.error;
    return within('options', issues ?? [{ path: '', message }]);
  }
  const { adapters } = configured.value;
  const ids = adapters.map(({ id }) => id);
  return within('adapters', [
    ...findRepeated(ids, 'id'),
    ...adapters.flatMap((one, index) =>
      within(String(index), checkAdapter(one)),
    ),
  ]);
}

/** Finds every fault in what a connector says of itself. It sends nothing. */
export function checkConnector(connector: Connector, options: Options): Faults {
  const { manifest, configFields } = connector;
  const keys = configFields.map(({ key }) => key);
  return [
    ...within('manifest', checkSchema(ConnectorManifest, manifest)),
    ...within('configFields', [
      ...configFields.flatMap((field, index) =>
        within(String(index), checkConfigField(field)),
      ),
      ...findRepeated(keys, 'key'),
    ]),
    ...checkAdapters(connector, options),
  ];
}
