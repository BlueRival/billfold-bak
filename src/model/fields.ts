import { z } from 'zod';
import { LedgerLine } from './journals';
import { RECORD_SCHEMAS } from './objects';
import type { ObjectType } from './operations';

const Properties = z
  .record(z.string(), z.json())
  .readonly()
  .default(() => ({}));

/** What a JSON Schema says about the fields of a record, or of each item of a list. */
const Part = z
  .object({
    properties: Properties,
    items: z
      .object({ properties: Properties })
      .readonly()
      .default(() => ({ properties: {} })),
  })
  .readonly();

interface Place {
  readonly part: z.infer<typeof Part>;
  /** The path of the record or list that the part is in, with a dot at its end. */
  readonly parent: string;
}

/** Each field that a type of record has, by its path, with what its JSON Schema says of it. */
function walkFields(
  type: ObjectType,
): readonly (readonly [string, z.core.util.JSONType])[] {
  const schema =
    type === 'ledger_line' ? LedgerLine : RECORD_SCHEMAS[type].read;
  const found: (readonly [string, z.core.util.JSONType])[] = [];
  const places: Place[] = [
    { part: Part.parse(z.toJSONSchema(schema)), parent: '' },
  ];
  // The list grows while it is walked, until every part has had its turn.
  for (const { part, parent } of places) {
    const fields = { ...part.properties, ...part.items.properties };
    for (const [name, inner] of Object.entries(fields)) {
      const path = `${parent}${name}`;
      found.push([path, inner]);
      places.push({ part: Part.parse(inner), parent: `${path}.` });
    }
  }
  return found;
}

/** The path of each field that a type of record has, for example `lines.amount`. */
export const listFields = (type: ObjectType): readonly string[] =>
  walkFields(type).map(([path]) => path);

const Enum = z.object({ enum: z.array(z.string()).readonly() });

/** The values of each field of a type of record that has a fixed set of them, by its path. */
export function listEnums(
  type: ObjectType,
): Readonly<Record<string, readonly string[]>> {
  return Object.fromEntries(
    walkFields(type).flatMap(([path, inner]) => {
      const found = Enum.safeParse(inner);
      return found.success ? [[path, found.data.enum]] : [];
    }),
  );
}
