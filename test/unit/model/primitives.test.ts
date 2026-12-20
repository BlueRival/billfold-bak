import { describe, expect, it } from 'vitest';
import {
  ConnectorId,
  CurrencyCode,
  Decimal,
  Instant,
  LocalDate,
  MinorAmount,
} from '../../../src/model/primitives';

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

describe('Instant', () => {
  it.each([
    ['whole seconds', '2026-12-13T07:10:00Z'],
    ['milliseconds', '2026-12-13T07:10:00.123Z'],
  ])('accepts %s', (_what, text) => {
    expect(Instant.parse(text)).toBe(text);
  });

  it.each([
    ['a time with an offset', '2026-12-13T07:10:00+00:00'],
    ['a time with no zone', '2026-12-13T07:10:00'],
    ['a day the month does not have', '2026-02-30T07:10:00Z'],
    ['hour 24', '2026-12-13T24:00:00Z'],
    ['a time without seconds', '2026-12-13T07:10Z'],
    ['more digits than milliseconds', '2026-12-13T07:10:00.1234Z'],
  ])('refuses %s', (_what, text) => {
    expect(Instant.safeParse(text).success).toBe(false);
  });
});

describe('Decimal', () => {
  it.each(['0', '-0.5', '8.25', '1200', '10.500'])('accepts %s', text => {
    expect(Decimal.parse(text)).toBe(text);
  });

  it.each(['', '.5', '5.', '+5', '05', '1e3', '1,000', '1\n', 'NaN'])(
    'refuses %j',
    text => {
      expect(Decimal.safeParse(text).success).toBe(false);
    },
  );
});

describe('MinorAmount', () => {
  it('accepts the largest whole number that is exact', () => {
    expect(MinorAmount.parse(9007199254740991)).toBe(9007199254740991);
  });

  it.each([0.5, 9007199254740992, Infinity, NaN])('refuses %d', amount => {
    expect(MinorAmount.safeParse(amount).success).toBe(false);
  });
});

describe('codes and ids', () => {
  it('refuses a currency that is not three capital letters', () => {
    expect(CurrencyCode.safeParse('USD').success).toBe(true);
    expect(CurrencyCode.safeParse('usd').success).toBe(false);
    expect(CurrencyCode.safeParse('USDT').success).toBe(false);
  });

  it('refuses a connector id that cannot be part of a package name', () => {
    expect(ConnectorId.safeParse('books-2').success).toBe(true);
    expect(ConnectorId.safeParse('Books').success).toBe(false);
    expect(ConnectorId.safeParse('2books').success).toBe(false);
  });
});
