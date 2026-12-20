import { z } from 'zod';
import type { JsonValue } from '../../contract/http';
import type {
  FieldCapability,
  ObjectCapabilities,
} from '../../model/operations';
import type { Result } from '../../model/result';
import { tableFor } from '../../runtime/enforce';
import type { Issue, Write } from '../../runtime/enforce';
import {
  fieldsOf,
  isList,
  join as joinField,
  partsOf,
  placesOf,
} from '../../runtime/places';
import type { Place } from '../../runtime/places';

/** A record of any type. */
export type Fields = Readonly<Record<string, JsonValue>>;
export const Fields = z.record(z.string(), z.json()).readonly();

/** Whether a change was refused because the record is in use. */
export const isInUse = (answer: Result<Fields>): boolean =>
  !answer.ok && answer.error.reason === 'record_in_use';

/** A record without the fields that are undefined, at any depth. */
export const toFields = (record: object): Fields =>
  Fields.parse(JSON.parse(JSON.stringify(record)));

/** Puts a value together again from the parts that are left of it. */
function join(place: Place, left: ReadonlyMap<string, JsonValue>): JsonValue {
  const parts = partsOf(place).flatMap(({ path }) => {
    const value = left.get(path);
    return value === undefined ? [] : [{ path, value }];
  });
  if (Array.isArray(place.value)) {
    return parts.map(({ value }) => value);
  }
  return Object.fromEntries(
    parts.map(({ path, value }) => [
      path.slice(path.lastIndexOf('.') + 1),
      value,
    ]),
  );
}

const hasParts = ({ value }: Place): boolean =>
  value !== null && typeof value === 'object';

/** Changes each value in a record, the innermost first. Undefined takes the value out. */
export function change(
  record: Fields,
  to: (place: Place) => JsonValue | undefined,
): Fields {
  const left = new Map<string, JsonValue>();
  for (const place of placesOf(record).toReversed()) {
    const value = hasParts(place) ? join(place, left) : place.value;
    const changed = place.field === '' ? value : to({ ...place, value });
    if (changed !== undefined) {
      left.set(place.path, changed);
    }
  }
  return Fields.parse(left.get(''));
}

/** What a table says can be written of one type of record. */
export type Table = Pick<
  ObjectCapabilities,
  'fields' | 'cases' | 'createModes'
>;

export function canWrite(
  fields: Table['fields'],
  field: string,
  write: Write,
): boolean {
  const can = fields[field]?.[write] ?? 'unsupported';
  return can !== 'unsupported';
}

/**
 * The end of a text that is too long for its field, the first entries of a list that is too long,
 * and the value of the field that a field must equal. Other values stay as they are.
 */
function fit(
  { value }: Place,
  { maxLength = Infinity, maxItems, equals }: FieldCapability,
  record: Fields,
): JsonValue {
  const other = equals === undefined ? undefined : record[equals];
  if (other !== undefined) {
    return other;
  }
  if (isList(value)) {
    return value.slice(0, maxItems);
  }
  return typeof value === 'string' ? value.slice(-maxLength) : value;
}

/** An object without the fields that its other fields exclude. Other values stay as they are. */
function apartFrom(value: JsonValue, field: string, { fields }: Table) {
  const own = fieldsOf(value);
  if (own === undefined) {
    return value;
  }
  const out = new Set(
    Object.keys(own).flatMap(
      name => fields[joinField(field, name)]?.excludes ?? [],
    ),
  );
  return Object.fromEntries(
    Object.entries(own).filter(([name]) => !out.has(joinField(field, name))),
  );
}

/** Leaves out of a record what cannot be written, and shortens texts that are too long. */
export function keep(record: Fields, all: Table, write: Write): Fields {
  const table = tableFor(all, record);
  const kept = change(record, place => {
    const { value, field } = place;
    if (field === 'post') {
      return write === 'create' ? value : undefined;
    }
    const own = table.fields[field];
    if (own !== undefined && own[write] !== 'unsupported') {
      return apartFrom(fit(place, own, record), field, table);
    }
    // A new record needs each of its lists, so one that cannot be written is empty.
    const isNeeded = write === 'create' || field.includes('.');
    return Array.isArray(value) && isNeeded ? [] : undefined;
  });
  return Fields.parse(apartFrom(kept, '', table));
}

// Two ways to write one number, such as 10 and 10.00, are the same value.
const NUMBER = /^-?[0-9]+\.[0-9]+$/;
const plain = (value: JsonValue | undefined): JsonValue | undefined =>
  typeof value === 'string' && NUMBER.test(value)
    ? value.replace(/\.?0+$/, '')
    : value;

function isSame(written: Place, read: JsonValue | undefined): boolean {
  if (Array.isArray(written.value)) {
    return Array.isArray(read) && read.length === written.value.length;
  }
  return hasParts(written)
    ? read !== undefined
    : plain(written.value) === plain(read);
}

const show = (value: JsonValue | undefined): string =>
  value === undefined ? 'nothing' : JSON.stringify(value);

/** Finds each value that was written and that reads back as something else. */
export function findDifferences(
  written: Fields,
  read: Fields,
  table: Table,
): readonly Issue[] {
  const { fields } = tableFor(table, written);
  const found = new Map(placesOf(read).map(({ path, value }) => [path, value]));
  return placesOf(written)
    .filter(({ field }) => fields[field]?.read === true)
    .filter(place => !isSame(place, found.get(place.path)))
    .map(({ path, value }) => ({
      path,
      message: `It was written as ${show(value)} and reads back as ${show(found.get(path))}.`,
    }));
}
