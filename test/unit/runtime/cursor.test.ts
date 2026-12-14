import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AdapterId } from '../../../src/model/credentials';
import { ConnectorId } from '../../../src/model/primitives';
import {
  decodeCursor,
  encodeCursor,
  unwrapCursor,
  wrapCursor,
} from '../../../src/runtime/cursor';

const PageCursor = z.strictObject({ v: z.literal(1), page: z.int() });
const FAKE = ConnectorId.parse('fake');
const V2 = AdapterId.parse('v2');

const failure = (code: string): object => ({ ok: false, error: { code } });

describe('the cursor of a connector', () => {
  it('gives back its fields', () => {
    const cursor = encodeCursor({ v: 1, page: 3 });
    expect(decodeCursor(cursor, PageCursor)).toEqual({
      ok: true,
      value: { v: 1, page: 3 },
    });
  });

  it('is expired when the adapter cannot read it any more', () => {
    const old = encodeCursor({ v: 1, offset: 3 });
    expect(decodeCursor(old, PageCursor)).toMatchObject(
      failure('cursor_expired'),
    );
  });
});

describe('the cursor of a host', () => {
  it('names the adapter that started the list', () => {
    const cursor = wrapCursor('next', { connectorId: FAKE, adapterId: V2 });
    expect(unwrapCursor(cursor, FAKE)).toEqual({
      ok: true,
      value: { adapterId: 'v2', cursor: 'next' },
    });
  });

  it.each([
    ['text that is not a cursor', 'page-2'],
    [
      'the cursor of another connector',
      wrapCursor('next', {
        connectorId: ConnectorId.parse('other'),
        adapterId: V2,
      }),
    ],
  ])('is refused when it is %s', (_what, cursor) => {
    expect(unwrapCursor(cursor, FAKE)).toMatchObject({
      ok: false,
      error: { code: 'validation_failed', issues: [{ path: 'cursor' }] },
    });
  });
});
