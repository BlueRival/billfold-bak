import type { JsonValue } from '../contract/http';
import type { BillfoldError } from '../model/errors';
import type { FieldCapability, ObjectCapabilities } from '../model/operations';
import { fieldsOf, isEmptyList, isList, join, partsOf } from './places';
import type { Place } from './places';

export type Issue = NonNullable<BillfoldError['issues']>[number];
export type Write = 'create' | 'update';
type Fields = Readonly<Record<string, JsonValue>>;

interface Table {
  readonly can: ObjectCapabilities;
  readonly write: Write;
  readonly record: Fields;
}

const NO_FIELD = 'This connection cannot write this field.';
const NO_VALUE = 'This connection cannot write this value.';
const NEEDED = 'This connection needs this field.';
const apart = (name: string): string =>
  `This connection cannot write this field together with ${name}.`;
const beside = (name: string): string =>
  `This connection needs this field together with ${name}.`;
const nameOf = (field: string): string =>
  field.slice(field.lastIndexOf('.') + 1);

function findMissing(place: Place, { can, write }: Table): readonly Issue[] {
  const fields = fieldsOf(place.value);
  if (fields === undefined || write === 'update') {
    return [];
  }
  return Object.entries(can.fields)
    .filter(([, { create }]) => create === 'required')
    .map(([field]) => ({ field, name: nameOf(field) }))
    .filter(({ field, name }) => field === join(place.field, name))
    .filter(
      ({ name }) => fields[name] === undefined || isEmptyList(fields[name]),
    )
    .map(({ name }) => ({ path: join(place.path, name), message: NEEDED }));
}

/** Finds the fields of one object that its other fields exclude, or need and do not have. */
function findPairs(place: Place, { can, write }: Table): readonly Issue[] {
  const fields = fieldsOf(place.value) ?? {};
  const isSet = (name: string) => fields[name] !== undefined;
  return Object.keys(fields).flatMap(name => {
    const { excludes = [], needs = [] } =
      can.fields[join(place.field, name)] ?? {};
    const pairs = [
      ...excludes
        .map(nameOf)
        .filter(isSet)
        .map(other => ({ other, message: apart(name) })),
      ...(write === 'create' ? needs : [])
        .map(nameOf)
        .filter(other => !isSet(other))
        .map(other => ({ other, message: beside(name) })),
    ];
    return pairs.map(({ other, message }) => ({
      path: join(place.path, other),
      message,
    }));
  });
}

/** What is wrong with the size of a list, or with a value that must equal another field. */
function checkShape(
  { value, path }: Place,
  { maxItems = Infinity, equals }: FieldCapability,
  record: Fields,
): readonly Issue[] {
  if (isList(value) && value.length > maxItems) {
    return [{ path, message: `The most entries are ${String(maxItems)}.` }];
  }
  const other = equals === undefined ? undefined : record[equals];
  return other === undefined || other === value
    ? []
    : [
        {
          path,
          message: `This connection needs the value of ${String(equals)} here.`,
        },
      ];
}

/** What is wrong with a value that is neither a list nor an object. */
function checkPlain(
  [value, path]: readonly [string | number | boolean, string],
  { values, maxLength: most = Infinity }: FieldCapability,
): readonly Issue[] {
  if (values?.includes(String(value)) === false) {
    return [{ path, message: NO_VALUE }];
  }
  return typeof value === 'string' && value.length > most
    ? [{ path, message: `The longest text is ${String(most)} characters.` }]
    : [];
}

function checkValue(
  place: Place,
  field: FieldCapability,
  record: Fields,
): readonly Issue[] {
  const shape = checkShape(place, field, record);
  const { value, path } = place;
  return shape.length > 0 || value === null || typeof value === 'object'
    ? shape
    : checkPlain([value, path], field);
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
  return { isKnown: true, issues: checkValue(place, field, table.record) };
}

/** The table of one record: the fields of each case it matches replace those of the object. */
export function tableFor<
  T extends Pick<ObjectCapabilities, 'fields' | 'cases'>,
>(can: T, record: Fields): T {
  const matched = (can.cases ?? []).filter(({ when }) =>
    Object.entries(when).every(([name, value]) => record[name] === value),
  );
  return matched.length === 0
    ? can
    : {
        ...can,
        fields: Object.fromEntries(
          [can.fields, ...matched.map(one => one.fields)].flatMap(one =>
            Object.entries(one),
          ),
        ),
      };
}

/** Finds each part of a record that this connection cannot write. */
export function findUnsupported(
  record: Fields,
  can: ObjectCapabilities,
  write: Write,
): readonly Issue[] {
  const table = { can: tableFor(can, record), write, record };
  const issues: Issue[] = [];
  const places: Place[] = [{ value: record, field: '', path: '' }];
  // The list grows while it is walked, until every part has had its turn.
  for (const place of places) {
    const found = checkPlace(place, table);
    issues.push(...found.issues);
    if (found.isKnown) {
      issues.push(...findMissing(place, table), ...findPairs(place, table));
      places.push(...partsOf(place));
    }
  }
  return issues;
}
