import { describe, expect, it } from 'vitest';
import { LocalDate } from '../../../src/model/primitives';

describe('LocalDate', () => {
  it.each([
    ['an ordinary day', '2026-12-13'],
    ['29 February of a leap year', '2028-02-29'],
    ['29 February of a century that is a leap year', '2000-02-29'],
  ])('accepts %s', (_what, text) => {
    expect(LocalDate.parse(text)).toBe(text);
  });

  it.each([
    ['a day the month does not have', '2026-04-31'],
    ['29 February of an ordinary year', '2026-02-29'],
    ['29 February of a century that is not a leap year', '2100-02-29'],
    ['month 13', '2026-13-01'],
    ['a date with a time', '2026-12-13T00:00:00Z'],
    ['a month of one digit', '2026-1-05'],
    ['a date with a line break after it', '2026-12-13\n'],
  ])('refuses %s', (_what, text) => {
    expect(LocalDate.safeParse(text).success).toBe(false);
  });
});
