// Check 6 of the connector contract suite (.agents/connector-contract.md section 10.1), on writes:
// the fixtures write every field that the table declares writable, and changing one value changes
// the requests.

import { isDeepStrictEqual } from 'node:util';
import { listEnums } from '../../model/fields';
import { ObjectType } from '../../model/operations';
import type { Issue, Write } from '../../runtime/enforce';
import { placesOf } from '../../runtime/places';
import type { Place } from '../../runtime/places';
import { canWrite, change, toFields } from '../client/record';
import type { Fields } from '../client/record';
import { pathOf } from './answers';
import type { Subject } from './answers';
import { changesOf } from './change';
import type { Case } from './fixtures';
import { casesOf, isLeaf } from './reads';
import type { Table } from './reads';
import { inputOf } from './operate';
import { send } from './request';
import type { Sent } from './request';

const WRITES: readonly Write[] = ['create', 'update'];

interface Written {
  readonly one: Case;
  readonly table: Table;
  readonly write: Write;
}

const fieldsOf = ({ one }: Written): Fields => toFields(inputOf(one.fixture));

/** The values of the input that have no parts of their own, in fields the table lets it write. */
const valuesOf = (written: Written): readonly Place[] =>
  placesOf(fieldsOf(written)).filter(
    ({ value, field }) =>
      typeof value !== 'object' &&
      canWrite(written.table, field, written.write),
  );

/** The fields without fields of their own that the table lets the operation write. */
const writableOf = (table: Table, write: Write): readonly string[] =>
  Object.keys(table).filter(
    field => canWrite(table, field, write) && isLeaf(table, field),
  );

/** The fixtures of one object and one operation. */
interface Group {
  readonly path: string;
  readonly table: Table;
  readonly write: Write;
  readonly members: readonly Written[];
}

function groupsOf(subject: Subject, all: readonly Written[]): readonly Group[] {
  const groups = new Map<string, Group>();
  for (const written of all) {
    const { one, table, write } = written;
    const key = `${one.object} ${write}`;
    const group = groups.get(key) ?? {
      path: `fixtures/${subject.adapter.id}/${one.object}`,
      table,
      write,
      members: [],
    };
    groups.set(key, { ...group, members: [...group.members, written] });
  }
  return [...groups.values()];
}

function unwritten({ path, table, write, members }: Group): readonly Issue[] {
  const written = new Set(
    members.flatMap(one => valuesOf(one).map(({ field }) => field)),
  );
  const missing = writableOf(table, write).filter(field => !written.has(field));
  return missing.length === 0
    ? []
    : [
        {
          path,
          message: `No \`${write}\` fixture writes these fields, which the table declares writable: ${missing.join(', ')}.`,
        },
      ];
}

/** The parts of a request that a value can change. Headers are left out: they carry the token and the clock. */
const partsOf = ({ requests }: Sent): readonly string[] =>
  requests.map(({ method, url, body }) => `${method} ${url} ${body}`);

/** Whether the requests stay the same when one value changes. False when the handle refuses every change. */
async function staysSame(
  subject: Subject,
  written: Written,
  { place, base }: { readonly place: Place; readonly base: Sent },
): Promise<boolean> {
  const { one } = written;
  const type = ObjectType.parse(one.object);
  const options =
    written.table[place.field]?.values ?? listEnums(type)[place.field];
  const tries = await Promise.all(
    changesOf(place.value, options).map(async changed => {
      const input = change(fieldsOf(written), ({ path, value }) =>
        path === place.path ? changed : value,
      );
      return await send(subject, one.object, { ...one.fixture, input });
    }),
  );
  const first = tries.find(({ outcome }) => outcome.ok);
  return (
    first !== undefined && isDeepStrictEqual(partsOf(first), partsOf(base))
  );
}

async function unchanged(
  subject: Subject,
  written: Written,
): Promise<readonly Issue[]> {
  const { one } = written;
  const base = await send(subject, one.object, one.fixture);
  const same = await Promise.all(
    valuesOf(written).map(
      async place => await staysSame(subject, written, { place, base }),
    ),
  );
  const fields = valuesOf(written)
    .filter((_, index) => same[index] === true)
    .map(({ field }) => field);
  return fields.length === 0
    ? []
    : [
        {
          path: pathOf(one),
          message: `The requests it sends stay the same when these fields change: ${fields.join(', ')}.`,
        },
      ];
}

/** Check 6 on writes, for one adapter. */
export async function checkWrites(
  subject: Subject,
  cases: readonly Case[],
): Promise<readonly Issue[]> {
  const all = casesOf(subject, cases, new Set(WRITES)).map(
    ({ one, table }): Written => ({
      one,
      table,
      write: one.fixture.operation === 'create' ? 'create' : 'update',
    }),
  );
  const found = await Promise.all(
    groupsOf(subject, all).map(async group => {
      const changes = await Promise.all(
        group.members.map(async one => await unchanged(subject, one)),
      );
      return [...unwritten(group), ...changes.flat()];
    }),
  );
  return found.flat();
}
