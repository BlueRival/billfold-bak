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

/** The path of each field that a type of record has, for example `lines.amount`. */
export function listFields(type: ObjectType): readonly string[] {
  const schema =
    type === 'ledger_line' ? LedgerLine : RECORD_SCHEMAS[type].read;
  const found: string[] = [];
  const places: Place[] = [
    { part: Part.parse(z.toJSONSchema(schema)), parent: '' },
  ];
  // The list grows while it is walked, until every part has had its turn.
  for (const { part, parent } of places) {
    const fields = { ...part.properties, ...part.items.properties };
    for (const [name, inner] of Object.entries(fields)) {
      const path = `${parent}${name}`;
      found.push(path);
      places.push({ part: Part.parse(inner), parent: `${path}.` });
    }
  }
  return found;
}
