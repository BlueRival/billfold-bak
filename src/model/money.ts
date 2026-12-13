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

const DIGITS: ReadonlyMap<string, number> = new Map(
  CURRENCIES.flatMap(({ digits, codes }) =>
    codes.split(/\s+/).map((code): [string, number] => [code, digits]),
  ),
);

/**
 * Turns an amount as an accounting system writes it into minor units. Nothing is rounded:
 * an amount with more digits than the currency has is refused, and so is a currency that is
 * not in ISO 4217. Zeros at the end of the fraction do not count as digits.
 */
export function toMinor(
  value: Decimal | number,
  currency: CurrencyCode,
): Result<MinorAmount> {
  const refused = err(createError('response_invalid'));
  const digits = DIGITS.get(currency);
  const text = Decimal.safeParse(String(value));
  if (digits === undefined || !text.success) {
    return refused;
  }
  const [whole = '', decimals = ''] = text.data.split('.');
  const fraction = decimals.replace(/0+$/, '');
  if (fraction.length > digits) {
    return refused;
  }
  const minor = Number(whole + fraction.padEnd(digits, '0'));
  // Adding 0 turns minus zero into zero.
  return Number.isSafeInteger(minor) ? ok(minor + 0) : refused;
}

/**
 * Writes minor units as a decimal number with all the digits of the currency. An amount that
 * is not a whole number is refused, and so is a currency that is not in ISO 4217.
 */
export function fromMinor(
  amount: MinorAmount,
  currency: CurrencyCode,
): Result<Decimal> {
  const digits = DIGITS.get(currency);
  if (digits === undefined || !MinorAmount.safeParse(amount).success) {
    return err(createError('validation_failed'));
  }
  const figures = String(Math.abs(amount)).padStart(digits + 1, '0');
  const point = figures.length - digits;
  const sign = amount < 0 ? '-' : '';
  const fraction = digits === 0 ? '' : `.${figures.slice(point)}`;
  return ok(Decimal.parse(`${sign}${figures.slice(0, point)}${fraction}`));
}
