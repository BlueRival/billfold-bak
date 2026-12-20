import type { JsonValue } from '../contract/http';

/** A value somewhere in a record. */
export interface Place {
  readonly value: JsonValue;
  /** Its name in the table, for example `lines.amount`. Empty for the record itself. */
  readonly field: string;
  /** Where it is, for example `lines.0.amount`. */
  readonly path: string;
}

export const join = (parent: string, name: string): string =>
  parent === '' ? name : `${parent}.${name}`;

export const isList = (value: JsonValue): value is readonly JsonValue[] =>
  Array.isArray(value);

export const isEmptyList = (value: JsonValue | undefined): boolean =>
  value !== undefined && isList(value) && value.length === 0;

/** The fields of a value that has fields. */
export function fieldsOf(
  value: JsonValue,
): Readonly<Record<string, JsonValue>> | undefined {
  return value === null || typeof value !== 'object' || isList(value)
    ? undefined
    : value;
}

/** The fields of a record, or the items of a list. */
export function partsOf({ value, field, path }: Place): readonly Place[] {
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

/** Every value in a record, the record itself first. */
export function placesOf(record: JsonValue): readonly Place[] {
  const places: Place[] = [{ value: record, field: '', path: '' }];
  // The list grows while it is walked, until every part has had its turn.
  for (const place of places) {
    places.push(...partsOf(place));
  }
  return places;
}
