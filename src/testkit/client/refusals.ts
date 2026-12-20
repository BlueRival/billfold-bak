// Tries what a connection does not list, and what is wrong for every connection.

import type { ErrorCode } from '../../model/errors';
import { Operation } from '../../model/operations';
import type { Result } from '../../model/result';
import { tableFor } from '../../runtime/enforce';
import type { Write } from '../../runtime/enforce';
import { placesOf } from '../../runtime/places';
import type { Part } from './parts';
import { canWrite, change, keep, toFields } from './record';
import type { Fields, Table } from './record';
import { SAMPLES } from './samples';
import { can, hasLedger } from './session';
import type { Session, Subject } from './session';
import { refusedIn, sampleOf } from './writes';

const LONG_AGO = '1970-01-01T00:00:00Z';
/** An id that no record has. It is a number, because some systems take nothing else. */
const NO_ID = '999999999';

type Call = (part: Part) => Promise<Result<object | void>>;

/** One call of each operation. It needs nothing to exist, because it must be refused. */
const CALLS: Readonly<Record<Operation, Call>> = {
  list: async part => await part.list(),
  get: async part => await part.get(NO_ID),
  create: async part => await part.create({}),
  update: async part => await part.update(NO_ID, {}),
  void: async part => await part.void(NO_ID),
  delete: async part => await part.delete(NO_ID),
  list_deleted: async part => await part.listDeleted({ since: LONG_AGO }),
};

async function checkOperations(subject: Subject): Promise<void> {
  const { session, type, part } = subject;
  for (const operation of Operation.options.filter(one => !can(subject, one))) {
    session.findings.expectError(
      `${type}.${operation}`,
      await CALLS[operation](part),
      { codes: ['unsupported'] },
    );
  }
}

/** A sample that is never written, so the records that it names do not have to exist. */
interface Trial {
  /** With every field, also those that cannot be written. */
  readonly sample: Fields;
  /** The fields of the sample. */
  readonly fields: ReadonlySet<string>;
  /** What of the sample is sent, and its fields. */
  readonly sent: Fields;
  readonly sentFields: ReadonlySet<string>;
  /** The table of what is sent, with the cases it matches, as core applies them. */
  readonly table: Table;
}

interface Trials {
  readonly write: Write;
  /** Only the samples that have nothing that is refused for another reason. */
  readonly trials: readonly Trial[];
}

const fieldsIn = (record: Fields): ReadonlySet<string> =>
  new Set(placesOf(record).map(place => place.field));

function trialsOf(subject: Subject, write: Write): Trials {
  const { session, type, table } = subject;
  const trials = SAMPLES[type]
    .map(make => toFields(make(session.draftKit)))
    .map(sample => {
      const sent = keep(sample, table, write);
      const fields = fieldsIn(sample);
      const own = tableFor(table, sent);
      return { sample, fields, sent, sentFields: fieldsIn(sent), table: own };
    })
    .filter(({ sent }) => refusedIn(sent, subject).length === 0);
  return { write, trials };
}

/** Each field of the type, with the record of the first trial that is wrong in it. */
function wrongIn(
  { table }: Subject,
  { trials }: Trials,
  recordOf: (field: string, trial: Trial) => Fields | undefined,
): readonly (readonly [string, Fields])[] {
  return Object.keys(table.fields).flatMap(field => {
    for (const trial of trials) {
      const record = recordOf(field, trial);
      if (record !== undefined) {
        return [[field, record] as const];
      }
    }
    return [];
  });
}

/** A record that must be refused, because of one field. */
interface Wrong {
  readonly write: Write;
  readonly field: string;
  readonly record: Fields;
  readonly codes?: readonly ErrorCode[];
}

async function refuse(
  { session, type, part }: Subject,
  { write, field, record, codes = ['unsupported'] }: Wrong,
): Promise<void> {
  const answer =
    write === 'create'
      ? await part.create(record)
      : await part.update(NO_ID, record);
  const path = `${type}.${write}.${field}`;
  session.findings.expectError(path, answer, { codes, fields: [field] });
}

const parentOf = (field: string): string =>
  field.slice(0, Math.max(0, field.lastIndexOf('.')));

const isWithin = (field: string, parent: string): boolean =>
  field === parent || field.startsWith(`${parent}.`);

/** The table of one record that can write one more field, with everything in it. */
function widen({ cases: _cases, ...table }: Table, field: string): Table {
  const fields = Object.entries({ ...table.fields }).map(([name, one]) => {
    const wider = { ...one, create: 'optional', update: 'optional' } as const;
    return [name, isWithin(name, field) ? wider : one] as const;
  });
  return { ...table, fields: Object.fromEntries(fields) };
}

/** Tries each field that cannot be written, where the record or list around it can be. */
async function checkFields(subject: Subject, trials: Trials): Promise<void> {
  const { write } = trials;
  const isOpen = (table: Table, field: string): boolean =>
    field === '' || canWrite(table.fields, field, write);
  // The field may be one that a case names, so what is sent is kept by the cases it then matches.
  const wrongWith = (sample: Fields, table: Table, field: string): Fields => {
    const first = keep(sample, widen(table, field), write);
    return keep(first, widen(tableFor(subject.table, first), field), write);
  };
  const found = wrongIn(subject, trials, (field, { sample, fields, table }) =>
    fields.has(field) && !isOpen(table, field) && isOpen(table, parentOf(field))
      ? wrongWith(sample, table, field)
      : undefined,
  );
  for (const [field, record] of found) {
    await refuse(subject, { write, field, record });
  }
}

/** Tries a text that is one longer than its field can hold. */
async function checkLengths(subject: Subject, trials: Trials): Promise<void> {
  const { write } = trials;
  const found = wrongIn(
    subject,
    trials,
    (field, { sent, sentFields, table }) => {
      const most = table.fields[field]?.maxLength;
      const long = 'x'.repeat(Number(most) + 1);
      return most !== undefined && sentFields.has(field)
        ? change(sent, place => (place.field === field ? long : place.value))
        : undefined;
    },
  );
  for (const [field, record] of found) {
    await refuse(subject, { write, field, record });
  }
}

/** Leaves out each field that this connection needs. */
async function checkRequired(subject: Subject, trials: Trials): Promise<void> {
  const found = wrongIn(
    subject,
    trials,
    (field, { sent, sentFields, table }) =>
      table.fields[field]?.create === 'required' && sentFields.has(field)
        ? change(sent, place =>
            place.field === field ? undefined : place.value,
          )
        : undefined,
  );
  // The second code is for a field that every connection needs.
  const codes = ['unsupported', 'validation_failed'] as const;
  for (const [field, record] of found) {
    await refuse(subject, { write: 'create', field, record, codes });
  }
}

async function checkCurrency(subject: Subject, trials: Trials): Promise<void> {
  const { session } = subject;
  if (session.can.currencies !== 'home_only') {
    return;
  }
  const foreign = session.kit.home === 'EUR' ? 'USD' : 'EUR';
  const found = wrongIn(subject, trials, (field, { sent, sentFields }) =>
    field === 'currency' && sentFields.has(field)
      ? { ...sent, currency: foreign }
      : undefined,
  );
  for (const [field, record] of found) {
    await refuse(subject, { write: 'create', field, record });
  }
}

/** Uses each option of a call where the connection says that it cannot. */
async function checkOptions(subject: Subject): Promise<void> {
  const { session, type, part, table } = subject;
  const refuseOption = (
    path: string,
    field: string,
    answer: Result<object | void>,
  ): void => {
    session.findings.expectError(`${type}.${path}.${field}`, answer, {
      codes: ['unsupported'],
      fields: [field],
    });
  };
  if (can(subject, 'list') && table.modifiedSince === 'none') {
    const answer = await part.list({ modifiedSince: LONG_AGO });
    refuseOption('list', 'modifiedSince', answer);
  }
  if (can(subject, 'update') && !table.optimisticConcurrency) {
    const answer = await part.update(NO_ID, {}, { expectedVersion: '1' });
    refuseOption('update', 'expectedVersion', answer);
  }
  if (can(subject, 'list_deleted') && table.deletedWithinDays !== undefined) {
    const answer = await part.listDeleted({ since: LONG_AGO });
    refuseOption('list_deleted', 'since', answer);
  }
}

/** Tries everything that the connection does not list for one type of record. */
export async function checkUnlisted(subject: Subject): Promise<void> {
  await checkOperations(subject);
  await checkOptions(subject);
  if (can(subject, 'create')) {
    const trials = trialsOf(subject, 'create');
    await checkFields(subject, trials);
    await checkLengths(subject, trials);
    await checkRequired(subject, trials);
    await checkCurrency(subject, trials);
  }
  if (can(subject, 'update')) {
    const trials = trialsOf(subject, 'update');
    await checkFields(subject, trials);
    await checkLengths(subject, trials);
  }
}

/** Uses an id that no record has. */
async function checkUnknown(subject: Subject): Promise<void> {
  const { session, type, part } = subject;
  const { kit, findings } = session;
  const [make] = SAMPLES[type];
  const changes =
    make === undefined ? {} : sampleOf(subject, { make, kit, write: 'update' });
  const calls: Readonly<Partial<Record<Operation, Call>>> = {
    get: CALLS.get,
    update: async () => await part.update(NO_ID, changes),
    void: CALLS.void,
    delete: CALLS.delete,
  };
  for (const operation of Operation.options.filter(one => can(subject, one))) {
    const call = calls[operation];
    if (call !== undefined) {
      findings.expectError(`${type}.${operation}.id`, await call(part), {
        codes: ['not_found'],
      });
    }
  }
}

/** Causes the errors that a caller can make with every connection. */
export async function checkErrors(subject: Subject): Promise<void> {
  const { session, type, part } = subject;
  const { findings } = session;
  await checkUnknown(subject);
  if (can(subject, 'create')) {
    const wanted = { codes: ['validation_failed'] } as const;
    findings.expectError(`${type}.create`, await part.create({}), wanted);
  }
  if (can(subject, 'list')) {
    const answer = await part.list({ pageSize: 0 });
    findings.expectError(`${type}.list.pageSize`, answer, {
      codes: ['validation_failed'],
      fields: ['pageSize'],
    });
  }
}

/** Asks for the ledger, where the connection does not list it. */
export async function checkNoLedger(session: Session): Promise<void> {
  if (!hasLedger(session)) {
    const query = { from: '2026-01-15', to: '2026-01-15' };
    const answer = await session.books.ledgerLines.list(query);
    const wanted = { codes: ['unsupported'] } as const;
    session.findings.expectError('ledger_line.list', answer, wanted);
  }
}
