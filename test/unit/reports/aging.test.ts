import { describe, expect, it } from 'vitest';
import type { Invoice } from '../../../src/model/documents';
import { AgedReport } from '../../../src/model/reports';
import { CurrencyCode, Decimal } from '../../../src/model/primitives';
import { agedReport } from '../../../src/reports/aging';
import { company, day, id } from './books';

const asOf = day('2026-12-31');
const names = new Map([
  [id('ada'), 'Ada'],
  [id('bob'), 'Bob'],
]);

let count = 0;
const invoice = (
  contact: string,
  dueDate: string,
  balance: number,
  more: Partial<Invoice> = {},
): Invoice => {
  count += 1;
  return {
    id: id(`i${String(count)}`),
    contactId: id(contact),
    issueDate: day('2026-01-01'),
    dueDate: day(dueDate),
    currency: company.homeCurrency,
    taxMode: 'none',
    status: 'open',
    lines: [],
    subtotal: balance,
    taxTotal: 0,
    total: balance,
    balance,
    ...more,
  };
};

const age = (documents: readonly Invoice[]) =>
  agedReport({
    kind: 'aged_receivables',
    asOf,
    currency: company.homeCurrency,
    documents,
    names,
  });

const amountsOf = (documents: readonly Invoice[]): readonly number[] => {
  const result = age(documents);
  return result.ok ? result.value.totals : [];
};

const due = (days: number): string =>
  new Date(Date.UTC(2026, 11, 31 - days)).toISOString().slice(0, 10);

const foreign = (balance: number, rate: string, code = 'EUR'): Invoice =>
  invoice('ada', '2026-12-31', balance, {
    currency: CurrencyCode.parse(code),
    exchangeRate: Decimal.parse(rate),
  });

describe('the aged report', () => {
  it('puts each document in its bucket on the boundaries', () => {
    const cases: readonly [number, readonly number[]][] = [
      [-5, [1, 0, 0, 0, 0]],
      [0, [1, 0, 0, 0, 0]],
      [1, [0, 1, 0, 0, 0]],
      [30, [0, 1, 0, 0, 0]],
      [31, [0, 0, 1, 0, 0]],
      [60, [0, 0, 1, 0, 0]],
      [61, [0, 0, 0, 1, 0]],
      [90, [0, 0, 0, 1, 0]],
      [91, [0, 0, 0, 0, 1]],
    ];
    for (const [days, expected] of cases) {
      expect(amountsOf([invoice('ada', due(days), 1)])).toEqual(expected);
    }
  });

  it('gives the default buckets and a row per contact in name order', () => {
    const result = age([
      invoice('bob', '2026-12-31', 300),
      invoice('ada', '2026-12-01', 200),
      invoice('ada', '2026-12-31', 100),
    ]);
    if (!result.ok) {
      throw new Error('The report failed.');
    }
    expect(AgedReport.parse(result.value)).toEqual(result.value);
    expect(result.value.buckets).toEqual([
      { fromDays: 0, toDays: 0 },
      { fromDays: 1, toDays: 30 },
      { fromDays: 31, toDays: 60 },
      { fromDays: 61, toDays: 90 },
      { fromDays: 91 },
    ]);
    expect(result.value.contacts).toEqual([
      {
        contactId: 'ada',
        contactName: 'Ada',
        amounts: [100, 200, 0, 0, 0],
        total: 300,
      },
      {
        contactId: 'bob',
        contactName: 'Bob',
        amounts: [300, 0, 0, 0, 0],
        total: 300,
      },
    ]);
    expect(result.value.totals).toEqual([400, 200, 0, 0, 0]);
  });

  it('leaves out documents that are not open or have nothing left to pay', () => {
    expect(
      amountsOf([
        invoice('ada', '2026-12-31', 0),
        invoice('ada', '2026-12-31', 5, { status: 'draft' }),
        invoice('ada', '2026-12-31', 5, { status: 'void' }),
      ]),
    ).toEqual([0, 0, 0, 0, 0]);
  });

  it('ages from the issue date when there is no due date', () => {
    const { dueDate: _, ...undated } = invoice('ada', '2026-12-31', 7);
    expect(amountsOf([{ ...undated, issueDate: day('2026-12-01') }])).toEqual([
      0, 7, 0, 0, 0,
    ]);
  });

  it('turns a foreign balance into the home currency, rounding half away from zero', () => {
    expect(amountsOf([foreign(1001, '1.5')])[0]).toBe(1502);
    expect(amountsOf([foreign(1000, '0.333')])[0]).toBe(333);
    expect(amountsOf([foreign(1000, '0.0067', 'JPY')])[0]).toBe(670);
    expect(amountsOf([foreign(10, '2')])[0]).toBe(20);
    expect(amountsOf([foreign(-1001, '1.5')])[0]).toBe(-1502);
  });

  it('refuses a foreign balance with no rate or no minor unit, and a contact with no name', () => {
    const unrated = invoice('ada', '2026-12-31', 1, {
      currency: CurrencyCode.parse('EUR'),
    });
    const stranger = invoice('eve', '2026-12-31', 1);
    const gold = foreign(1, '1', 'XAU');
    for (const documents of [[unrated], [stranger], [gold]]) {
      const result = age(documents);
      expect(result.ok || result.error.code).toBe('response_invalid');
    }
  });
});
