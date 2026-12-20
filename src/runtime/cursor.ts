import { z } from 'zod';
import type { JsonValue } from '../contract/http';
import { AdapterId } from '../model/credentials';
import { createError } from '../model/errors';
import { ConnectorId } from '../model/primitives';
import { err, ok } from '../model/result';
import type { Result } from '../model/result';
import { pack, unpack } from './text';

export interface CursorFields {
  /** Counts the layouts of the cursor. */
  readonly v: number;
  readonly [field: string]: JsonValue;
}

/** Makes the cursor of a connector. */
export function encodeCursor(fields: CursorFields): string {
  return pack(fields);
}

/** Reads what `encodeCursor` made. `cursor_expired` when the schema does not match. */
export function decodeCursor<T>(
  cursor: string,
  schema: z.ZodType<T>,
): Result<T> {
  const fields = unpack(cursor, schema);
  return fields === undefined ? err(createError('cursor_expired')) : ok(fields);
}

const HostCursor = z
  .strictObject({
    connectorId: ConnectorId,
    adapterId: AdapterId,
    /** The cursor of the connector. */
    cursor: z.string().min(1),
  })
  .readonly();
type HostCursor = z.infer<typeof HostCursor>;

/** Makes the cursor that a host gets: it names the adapter that can go on with the list. */
export function wrapCursor(
  cursor: string,
  from: Omit<HostCursor, 'cursor'>,
): string {
  return pack({ ...from, cursor });
}

export function unwrapCursor(
  text: string,
  connectorId: ConnectorId,
): Result<Pick<HostCursor, 'adapterId' | 'cursor'>> {
  const found = unpack(text, HostCursor);
  if (found?.connectorId !== connectorId) {
    const message = 'This is not a cursor of this connection.';
    const issues = [{ path: 'cursor', message }];
    return err(createError('validation_failed', { issues }));
  }
  return ok({ adapterId: found.adapterId, cursor: found.cursor });
}
