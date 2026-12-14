import { assert, jsonValue, property } from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { pack, unpack } from '../../../src/runtime/text';

describe('pack and unpack', () => {
  it('give back any value of JSON, through text that a URL can hold', () => {
    assert(
      property(jsonValue({ stringUnit: 'binary' }), value => {
        const text = JSON.stringify(value);
        const packed = pack(z.json().parse(JSON.parse(text)));
        expect(packed).toMatch(/^[\w-]+$/);
        expect(JSON.stringify(unpack(packed, z.json()))).toBe(text);
      }),
    );
  });

  it.each([
    ['nothing', ''],
    ['a text that is not packed', 'not packed at all!'],
    ['a packed value with another shape', pack({ other: 1 })],
  ])('give nothing for %s', (_what, text) => {
    expect(unpack(text, z.strictObject({ page: z.int() }))).toBeUndefined();
  });
});
