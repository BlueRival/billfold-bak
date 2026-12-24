import { assert, jsonValue, property } from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { pack, unpack } from '../../../src/runtime/text';

// zod leaves out a key with this name, because it could change what an object is.
const values = jsonValue({ stringUnit: 'binary' }).filter(
  value => !JSON.stringify(value).includes('"__proto__"'),
);

describe('pack and unpack', () => {
  it('give back any value of JSON, through text that a URL can hold', async () => {
    await assert(
      property(values, value => {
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
