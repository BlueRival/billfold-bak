import type { RecordType } from '../../model/objects';
import type {
  Capabilities,
  ObjectCapabilities,
  Operation,
} from '../../model/operations';
import type { CurrencyCode } from '../../model/primitives';
import type { Connection } from '../../runtime/connection';
import { tableFor } from '../../runtime/enforce';
import type { Write } from '../../runtime/enforce';
import { isEmptyList, placesOf } from '../../runtime/places';
import type { Findings } from './findings';
import { partOf } from './parts';
import type { Part } from './parts';
import type { Fields } from './record';
import type { Kit, Where } from './samples';

const PLACEHOLDER: Fields = {
  id: '1',
  contactId: '1',
  categoryId: '1',
  ratePercent: '10',
};

const everything = (): boolean => true;

export interface SessionSetup {
  readonly books: Connection;
  readonly home: CurrencyCode;
  readonly findings: Findings;
}

/** One run of the client suite: the books, what it has made in them, and what it has found. */
export class Session {
  readonly books: Connection;
  readonly can: Capabilities;
  readonly findings: Findings;
  /** Makes samples that name records in the books. */
  readonly kit: Kit;
  /** Makes samples that are never sent. They name records that do not exist. */
  readonly draftKit: Kit;
  readonly #known = new Map<RecordType, readonly Fields[]>();
  readonly #made = new Map<RecordType, readonly Fields[]>();
  /** The fields that were written with a value, such as `create invoice.lines.amount`. */
  readonly #used = new Set<string>();

  #run = 1;

  constructor({ books, home, findings }: SessionSetup) {
    this.findings = findings;
    this.books = books;
    this.can = books.capabilities();
    let labels = 0;
    this.kit = {
      home,
      label: () => {
        labels += 1;
        return `${String(this.#run)}-${String(labels)}`;
      },
      allowed: (where, values) => this.#allowed(where, values),
      find: (type, fits = everything) => this.known(type).findLast(fits),
      made: type => this.made(type).at(-1),
    };
    this.draftKit = {
      ...this.kit,
      find: () => PLACEHOLDER,
      made: () => PLACEHOLDER,
    };
  }

  /** Sets the number that tells the records of this run from those of the runs before it. */
  startRun(run: number): void {
    this.#run = run;
  }

  known(type: RecordType): readonly Fields[] {
    return this.#known.get(type) ?? [];
  }

  remember(type: RecordType, records: readonly Fields[]): void {
    this.#known.set(type, [...this.known(type), ...records]);
  }

  /** The records of a type that this run wrote, oldest first. */
  made(type: RecordType): readonly Fields[] {
    return this.#made.get(type) ?? [];
  }

  /** Remembers a record that this run wrote. */
  rememberMade(type: RecordType, record: Fields): void {
    this.remember(type, [record]);
    this.#made.set(type, [...(this.#made.get(type) ?? []), record]);
  }

  use(write: Write, type: RecordType, sent: Fields): void {
    for (const { field, value } of placesOf(sent)) {
      if (!isEmptyList(value)) {
        this.#used.add(`${write} ${type}.${field}`);
      }
    }
  }

  isUsed(write: Write, type: RecordType, field: string): boolean {
    return this.#used.has(`${write} ${type}.${field}`);
  }

  #allowed(
    { type, field, record = {} }: Where,
    values: readonly string[],
  ): readonly string[] {
    const table = this.can.objects[type];
    const can =
      table === undefined ? undefined : tableFor(table, record).fields[field];
    const isWritten = can !== undefined && can.create !== 'unsupported';
    return isWritten
      ? values.filter(value => can.values?.includes(value) ?? true)
      : [];
  }
}

/** One type of record in a run. */
export interface Subject {
  readonly session: Session;
  readonly type: RecordType;
  readonly part: Part;
  /** What the connection lists for this type. Without it, nothing works. */
  readonly table: ObjectCapabilities;
}

const NOTHING: ObjectCapabilities = {
  operations: [],
  fields: {},
  createModes: [],
  modifiedSince: 'none',
  optimisticConcurrency: false,
};

export const subjectOf = (session: Session, type: RecordType): Subject => ({
  session,
  type,
  part: partOf(session.books, type),
  table: session.can.objects[type] ?? NOTHING,
});

export const can = ({ table }: Subject, operation: Operation): boolean =>
  table.operations.includes(operation);

/** A text field of a record. Without it, an empty text. */
export function textIn(record: Fields, name: string): string {
  const value = record[name];
  return typeof value === 'string' ? value : '';
}

export const idOf = (record: Fields): string => textIn(record, 'id');

/** The option that says which version is changed, where versions are checked. */
export function versionOf({ table }: Subject, record: Fields): object {
  const { version } = record;
  return table.optimisticConcurrency ? { expectedVersion: version } : {};
}

export const hasLedger = ({ can: { objects } }: Session): boolean =>
  objects.ledger_line?.operations.includes('list') === true;
