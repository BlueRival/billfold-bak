import { createError } from './errors';
import { Decimal, MinorAmount } from './primitives';
import type { CurrencyCode } from './primitives';
import { err, ok } from './result';
import type { Result } from './result';

// The number of digits after the decimal point, by currency.
// Source: ISO 4217 list one, published 2026-09-17 and taken 2026-12-13 from
// https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml
// Codes that the list gives no minor unit, such as XAU for gold, are left out.
const CURRENCIES = [
  {
    digits: 0,
    codes:
      'BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF',
  },
  {
    digits: 2,
    codes: `AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BMD BND BOB BOV BRL BSD BTN BWP BYN BZD
    CAD CDF CHE CHF CHW CNY COP COU CRC CUP CVE CZK DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP
    GEL GHS GIP GMD GTQ GYD HKD HNL HTG HUF IDR ILS INR IRR JMD KES KGS KHR KPW KYD KZT LAK
    LBP LKR LRD LSL MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MXV MYR MZN NAD NGN NIO
    NOK NPR NZD PAB PEN PGK PHP PKR PLN QAR RON RSD RUB SAR SBD SCR SDG SEK SGD SHP SLE SOS
    SRD SSP STN SVC SYP SZL THB TJS TMT TOP TRY TTD TWD TZS UAH USD USN UYU UZS VED VES WST
    XAD XCD XCG YER ZAR ZMW ZWG`,
  },
  { digits: 3, codes: 'BHD IQD JOD KWD LYD OMR TND' },
  { digits: 4, codes: 'CLF UYW' },
] as const;

// Currencies that ISO 4217 no longer has. Old documents still have them.
// Source: every currency with a minor unit that was on a list one published from 2013 on and is
// off it now. The digits are from those lists, as kept by https://web.archive.org for
// www.currency-iso.org/dam/downloads/ (dl_iso_table_a1.xml, table_a1.xml, lists/list_one.xml)
// and for the address above. Taken 2026-12-13.
const RETIRED = [
  { digits: 0, codes: 'BYR' },
  { digits: 2, codes: 'ANG BGN CUC HRK LTL LVL MRO SLL STD USS VEF ZWL' },
] as const;

const DIGITS: ReadonlyMap<string, number> = new Map(
  [...CURRENCIES, ...RETIRED].flatMap(({ digits, codes }) =>
    codes.split(/\s+/).map((code): [string, number] => [code, digits]),
  ),
);

/** The number of digits after the decimal point in the currency, if it has amounts. */
export function digitsOf(currency: CurrencyCode): number | undefined {
  return DIGITS.get(currency);
}

const refuse = (path: string, message: string): Result<never> =>
  err(createError('validation_failed', { issues: [{ path, message }] }));

const refuseCurrency = (): Result<never> =>
  refuse('currency', 'This is not a currency that has amounts.');

// One pass over the digits. The pattern /0+$/ starts again at every zero, so it takes many
// seconds for a very long text.
const withoutLastZeros = (digits: string): string =>
  digits.slice(0, Array.from(digits).findLastIndex(one => one !== '0') + 1);

/**
 * Turns a decimal number, such as `12.34`, into minor units. Nothing is rounded: an amount with
 * more digits than the currency has is refused. Zeros at the end of the fraction do not count
 * as digits. Text has a point before the fraction and no other separator.
 */
export function toMinorUnits(
  value: string | number,
  currency: CurrencyCode,
): Result<MinorAmount> {
  const digits = DIGITS.get(currency);
  if (digits === undefined) {
    return refuseCurrency();
  }
  const text = Decimal.safeParse(String(value));
  if (!text.success) {
    return refuse('value', 'This is not a decimal number, such as 12.34.');
  }
  const [whole = '', decimals = ''] = text.data.split('.');
  const fraction = withoutLastZeros(decimals);
  if (fraction.length > digits) {
    return refuse('value', 'This has more digits than the currency has.');
  }
  const minor = Number(whole + fraction.padEnd(digits, '0'));
  // Adding 0 turns minus zero into zero.
  return Number.isSafeInteger(minor)
    ? ok(minor + 0)
    : refuse('value', 'This is too large to be exact.');
}

/** Writes minor units as a decimal number with all the digits of the currency. */
export function fromMinorUnits(
  amount: MinorAmount,
  currency: CurrencyCode,
): Result<Decimal> {
  const digits = DIGITS.get(currency);
  if (digits === undefined) {
    return refuseCurrency();
  }
  if (!MinorAmount.safeParse(amount).success) {
    return refuse('amount', 'This is not a whole number of minor units.');
  }
  const figures = String(Math.abs(amount)).padStart(digits + 1, '0');
  const point = figures.length - digits;
  const sign = amount < 0 ? '-' : '';
  const fraction = digits === 0 ? '' : `.${figures.slice(point)}`;
  return ok(Decimal.parse(`${sign}${figures.slice(0, point)}${fraction}`));
}
