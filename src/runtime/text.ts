import type { z } from 'zod';
import type { JsonValue } from '../contract/http';

/** Packs a value into one word of letters, digits, "-" and "_". It is not encrypted. */
export function pack(value: JsonValue): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

/** Reads a JSON text through a schema. Undefined when it does not match. */
export function parseJson<T>(
  text: string,
  schema: z.ZodType<T>,
): z.ZodSafeParseResult<T> | undefined {
  try {
    return schema.safeParse(JSON.parse(text));
  } catch {
    return undefined;
  }
}

/** Reads what `pack` made. Undefined when the text is anything else. */
export function unpack<T>(text: string, schema: z.ZodType<T>): T | undefined {
  const json = Buffer.from(text, 'base64url').toString('utf8');
  return parseJson(json, schema)?.data;
}
