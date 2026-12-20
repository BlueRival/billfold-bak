import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { validate } from '../../../src/runtime/validate';

const Shape = z.strictObject({
  lines: z.array(z.strictObject({ n: z.int() })),
});

describe('validate', () => {
  it('gives the value that matches', () => {
    const value = { lines: [{ n: 1 }] };
    expect(validate(Shape, value)).toEqual({ ok: true, value });
  });

  it('names each part that does not match, by its path', () => {
    const result = validate(Shape, { lines: [{ n: 1 }, { n: 0.5 }] });
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'validation_failed', issues: [{ path: 'lines.1.n' }] },
    });
  });

  it('names each key that should not be there', () => {
    const result = validate(Shape, {
      lines: [Object.assign({ n: 1 }, { a: 1, b: 2 })],
    });
    expect(result).toMatchObject({
      error: {
        issues: [
          { path: 'lines.0.a', message: 'There is no such field.' },
          { path: 'lines.0.b', message: 'There is no such field.' },
        ],
      },
    });
  });

  it('can give another code', () => {
    expect(validate(z.string(), '', 'config_invalid')).toEqual({
      ok: true,
      value: '',
    });
    expect(validate(z.url(), '', 'config_invalid')).toMatchObject({
      error: { code: 'config_invalid', issues: [{ path: '' }] },
    });
  });
});
