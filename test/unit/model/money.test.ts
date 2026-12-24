import { assert, constantFrom, maxSafeInteger, property } from 'fast-check';
import { describe, expect, it } from 'vitest';
import { fromMinorUnits, toMinorUnits } from '../../../src/model/money';
import { CurrencyCode } from '../../../src/model/primitives';

const currency = (code: string): CurrencyCode => CurrencyCode.parse(code);

describe('toMinorUnits', () => {
  it.each([
    ['12.34', 'USD', 1234],
    ['-12.3', 'USD', -1230],
    ['5', 'USD', 500],
    ['0.07', 'USD', 7],
    ['1200', 'JPY', 1200],
    ['1.234', 'BHD', 1234],
    ['1.2345', 'CLF', 12345],
    // Zeros at the end change nothing, so nothing is rounded.
    ['12.3400', 'USD', 1234],
    ['1200.00', 'JPY', 1200],
    ['90071992547409.91', 'USD', 9007199254740991],
    // Retired currencies, which old documents still have.
    ['12.34', 'HRK', 1234],
    ['1200', 'BYR', 1200],
  ])('turns %s %s into %d', (text, code, minor) => {
    expect(toMinorUnits(text, currency(code))).toEqual({
      ok: true,
      value: minor,
    });
  });

  it('turns a number into the amount it is written as', () => {
    // 1.005 * 1000 and 4.35 * 100 are not whole numbers in floating point.
    expect(toMinorUnits(4.35, currency('USD'))).toEqual({
      ok: true,
      value: 435,
    });
    expect(toMinorUnits(1.005, currency('BHD'))).toEqual({
      ok: true,
      value: 1005,
    });
  });

  // Looking for the last zeros again from each zero takes longer than a test may.
  it('reads a very long fraction in one pass', () => {
    const zeros = '0'.repeat(200_000);

    expect(toMinorUnits(`1.5${zeros}`, currency('USD'))).toEqual({
      ok: true,
      value: 150,
    });
    expect(toMinorUnits(`1.5${zeros}1`, currency('USD'))).toMatchObject({
      ok: false,
    });
  });

  it('gives zero, not minus zero', () => {
    const zero = toMinorUnits('-0.00', currency('USD'));
    expect(zero).toStrictEqual({ ok: true, value: 0 });
  });

  it.each([
    ['more digits than the currency has', 12.345, 'USD', 'value'],
    ['a fraction of a currency that has none', 0.5, 'JPY', 'value'],
    ['a number written with an exponent', 1e-7, 'USD', 'value'],
    ['a value that is not a number', NaN, 'USD', 'value'],
    ['text that is not a number', 'twelve', 'USD', 'value'],
    ['an amount with a thousands separator', '1,234.00', 'USD', 'value'],
    ['an amount too large to be exact', 90071992547409920, 'USD', 'value'],
    ['a currency that is not in the list', 1, 'ZZZ', 'currency'],
    ['a code that has no minor unit', 1, 'XAU', 'currency'],
  ])('refuses %s', (_what, value, code, path) => {
    expect(toMinorUnits(value, currency(code))).toMatchObject({
      ok: false,
      error: { code: 'validation_failed', issues: [{ path }] },
    });
  });
});

describe('fromMinorUnits', () => {
  it.each([
    [1234, 'USD', '12.34'],
    [7, 'USD', '0.07'],
    [-7, 'USD', '-0.07'],
    [0, 'USD', '0.00'],
    [1200, 'JPY', '1200'],
    [-5, 'BHD', '-0.005'],
  ])('turns %d %s into %s', (minor, code, text) => {
    expect(fromMinorUnits(minor, currency(code))).toEqual({
      ok: true,
      value: text,
    });
  });

  it.each([
    ['a currency that is not in the list', 1, 'ZZZ', 'currency'],
    ['an amount that is not whole', 0.5, 'USD', 'amount'],
  ])('refuses %s', (_what, minor, code, path) => {
    expect(fromMinorUnits(minor, currency(code))).toMatchObject({
      ok: false,
      error: { code: 'validation_failed', issues: [{ path }] },
    });
  });

  it('gives back every amount unchanged, with 0, 2, 3 and 4 digits', async () => {
    const code = constantFrom('JPY', 'USD', 'BHD', 'CLF');
    await assert(
      property(maxSafeInteger(), code, (minor, name) => {
        const text = fromMinorUnits(minor, currency(name));
        const back = text.ok ? toMinorUnits(text.value, currency(name)) : text;
        expect(back).toEqual({ ok: true, value: minor });
      }),
      { seed: 20261213 },
    );
  });
});
