// Check 6 of the connector contract suite (.agents/connector-contract.md section 10.1), on reads:
// the fixtures fill every field that the table declares readable, and none that it declares
// unreadable.

import { z } from 'zod';
import type { FieldCapability, Operation } from '../../model/operations';
import { ObjectType } from '../../model/operations';
import type { Issue } from '../../runtime/enforce';
import { isEmptyList, placesOf } from '../../runtime/places';
import { Fields, toFields } from '../client/record';
import { pathOf } from './answers';
import type { Subject } from './answers';
import { isSuccess } from './fixtures';
import type { Case, FixtureObject } from './fixtures';
import { send } from './request';

/** What an adapter declares of each field of one type of record, by its path. */
export type Table = Readonly<Record<string, FieldCapability>>;

/** Whether a field of the table has no fields of its own. A field with fields is covered by them. */
export const isLeaf = (table: Table, field: string): boolean =>
  !Object.keys(table).some(other => other.startsWith(`${field}.`));

/** The table of an object, when the adapter declares one for it. */
export function tableOf(
  { adapter }: Subject,
  object: FixtureObject,
): Table | undefined {
  const type = ObjectType.safeParse(object);
  return type.success
    ? adapter.capabilities.objects[type.data]?.fields
    : undefined;
}

/** The success fixtures of the adapter whose operation is in a set, with the table of their object. */
export function casesOf(
  subject: Subject,
  cases: readonly Case[],
  operations: ReadonlySet<Operation>,
): readonly { readonly one: Case; readonly table: Table }[] {
  return cases.flatMap(one => {
    const table = tableOf(subject, one.object);
    const isMine =
      one.adapterId === subject.adapter.id &&
      operations.has(one.fixture.operation) &&
      isSuccess(one.fixture.response.status);
    return isMine && table !== undefined ? [{ one, table }] : [];
  });
}

/** The operations that give records of the object. */
export const GIVES: ReadonlySet<Operation> = new Set([
  'get',
  'create',
  'update',
  'void',
  'list',
]);

const Listed = z.object({ items: z.array(Fields).readonly() });

/** The records that a value holds: the items of a page, else the value itself. */
export function recordsOf(
  operation: Operation,
  value: object,
): readonly Fields[] {
  const fields = toFields(value);
  return operation === 'list' ? Listed.parse(fields).items : [fields];
}

interface Read {
  readonly one: Case;
  readonly table: Table;
  readonly filled: ReadonlySet<string>;
}

async function readOf(
  subject: Subject,
  { one, table }: { readonly one: Case; readonly table: Table },
): Promise<Read> {
  const { outcome } = await send(subject, one.object, one.fixture);
  const records =
    outcome.ok && outcome.value !== undefined
      ? recordsOf(one.fixture.operation, outcome.value)
      : [];
  const fields = records.flatMap(record =>
    placesOf(record)
      .filter(({ value }) => value !== null && !isEmptyList(value))
      .map(({ field }) => field),
  );
  return { one, table, filled: new Set(fields.filter(field => field !== '')) };
}

function unreadable({ one, table, filled }: Read): readonly Issue[] {
  const wrong = [...filled].filter(field => table[field]?.read !== true);
  return wrong.length === 0
    ? []
    : [
        {
          path: pathOf(one),
          message: `It fills these fields, which the table declares unreadable: ${wrong.join(', ')}.`,
        },
      ];
}

function unfilled(
  path: string,
  { table, reads }: { readonly table: Table; readonly reads: readonly Read[] },
): readonly Issue[] {
  const filled = new Set(reads.flatMap(read => [...read.filled]));
  const missing = Object.entries(table)
    .filter(
      ([field, { read }]) => read && isLeaf(table, field) && !filled.has(field),
    )
    .map(([field]) => field);
  return missing.length === 0
    ? []
    : [
        {
          path,
          message: `No fixture fills these fields, which the table declares readable: ${missing.join(', ')}.`,
        },
      ];
}

/** Check 6 on reads, for one adapter. */
export async function checkReads(
  subject: Subject,
  cases: readonly Case[],
): Promise<readonly Issue[]> {
  const reads = await Promise.all(
    casesOf(subject, cases, GIVES).map(
      async found => await readOf(subject, found),
    ),
  );
  // One read of each object, which carries the table of the object.
  const firsts = new Map(
    reads.toReversed().map(read => [read.one.object, read]),
  );
  return [...firsts.values()].toReversed().flatMap(({ one, table }) => {
    const mine = reads.filter(read => read.one.object === one.object);
    return [
      ...unfilled(`fixtures/${subject.adapter.id}/${one.object}`, {
        table,
        reads: mine,
      }),
      ...mine.flatMap(unreadable),
    ];
  });
}
