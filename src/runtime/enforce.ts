import type { JsonValue } from '../contract/http';
import type { BillfoldError } from '../model/errors';
import type { FieldCapability, ObjectCapabilities } from '../model/operations';

export type Issue = NonNullable<BillfoldError['issues']>[number];
export type Write = 'create' | 'update';

/** A value somewhere in a record. */
interface Place {
  readonly value: JsonValue;
  /** Its name in the table, for example `lines.amount`. Empty for the record itself. */
  readonly field: string;
  /** Where it is, for example `lines.0.amount`. */
  readonly path: string;
}

interface Table {
  readonly can: ObjectCapabilities;
  readonly write: Write;
}

const NO_FIELD = 'This connection cannot write this field.';
const NO_VALUE = 'This connection cannot write this value.';
const NEEDED = 'This connection needs this field.';

const join = (parent: string, name: string): string =>
  parent === '' ? name : `${parent}.${name}`;

const isList = (value: JsonValue): value is readonly JsonValue[] =>
  Array.isArray(value);

const isEmptyList = (value: JsonValue | undefined): boolean =>
  value !== undefined && isList(value) && value.length === 0;

/** The fields of a value that has fields. */
function fieldsOf(
  value: JsonValue,
): Readonly<Record<string, JsonValue>> | undefined {
  return value === null || typeof value !== 'object' || isList(value)
    ? undefined
    : value;
}

function partsOf({ value, field, path }: Place): readonly Place[] {
  if (isList(value)) {
    return value.map((item, index) => ({
      value: item,
      field,
      path: join(path, String(index)),
    }));
  }
  return Object.entries(fieldsOf(value) ?? {}).map(([name, part]) => ({
    value: part,
    field: join(field, name),
    path: join(path, name),
  }));
}

function findMissing(place: Place, { can, write }: Table): readonly Issue[] {
  const fields = fieldsOf(place.value);
  if (fields === undefined || write === 'update') {
    return [];
  }
  return Object.entries(can.fields)
    .filter(([, { create }]) => create === 'required')
    .map(([field]) => ({
      field,
      name: field.slice(field.lastIndexOf('.') + 1),
    }))
    .filter(({ field, name }) => field === join(place.field, name))
    .filter(
      ({ name }) => fields[name] === undefined || isEmptyList(fields[name]),
    )
    .map(({ name }) => ({ path: join(place.path, name), message: NEEDED }));
}

function checkValue(
  { value, path }: Place,
  { values, maxLength }: FieldCapability,
): readonly Issue[] {
  if (value === null || typeof value === 'object') {
    return [];
  }
  if (values?.includes(String(value)) === false) {
    return [{ path, message: NO_VALUE }];
  }
  const most = maxLength ?? Infinity;
  return typeof value === 'string' && value.length > most
    ? [{ path, message: `The longest text is ${String(most)} characters.` }]
    : [];
}

function checkPost({ value, path }: Place, { can }: Table): readonly Issue[] {
  const mode = value === true ? 'posted' : 'draft';
  return can.createModes.includes(mode) ? [] : [{ path, message: NO_VALUE }];
}

// An empty list in something new says that there is nothing to write. In a record that exists,
// it says to take away what is there.
const saysNothing = ({ value, field }: Place, { write }: Table): boolean =>
  isEmptyList(value) && (write === 'create' || field.includes('.'));

/** Whether the table has this place, and what is wrong with the place itself. */
function checkPlace(
  place: Place,
  table: Table,
): { readonly isKnown: boolean; readonly issues: readonly Issue[] } {
  if (place.field === '') {
    return { isKnown: true, issues: [] };
  }
  if (place.field === 'post') {
    return { isKnown: true, issues: checkPost(place, table) };
  }
  const field = table.can.fields[place.field];
  if (field === undefined || field[table.write] === 'unsupported') {
    const issues = saysNothing(place, table)
      ? []
      : [{ path: place.path, message: NO_FIELD }];
    return { isKnown: false, issues };
  }
  return { isKnown: true, issues: checkValue(place, field) };
}

/** Finds each part of a record that this connection cannot write. */
export function findUnsupported(
  record: JsonValue,
  can: ObjectCapabilities,
  write: Write,
): readonly Issue[] {
  const table = { can, write };
  const issues: Issue[] = [];
  const places: Place[] = [{ value: record, field: '', path: '' }];
  // The list grows while it is walked, until every part has had its turn.
  for (const place of places) {
    const found = checkPlace(place, table);
    issues.push(...found.issues);
    if (found.isKnown) {
      issues.push(...findMissing(place, table));
      places.push(...partsOf(place));
    }
  }
  return issues;
}
