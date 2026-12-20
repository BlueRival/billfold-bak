import { describe, expect, it } from 'vitest';
import type { CreditNote, Invoice } from '../../../src/model/documents';
import type { Payment } from '../../../src/model/payments';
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

const credit = (
  contact: string,
  issueDate: string,
  balance: number,
  more: Partial<CreditNote> = {},
): CreditNote => {
  const { dueDate: _, ...owed } = invoice(contact, issueDate, balance);
  return { ...owed, issueDate: day(issueDate), allocations: [], ...more };
};

const payment = (
  contact: string,
  date: string,
  unallocated: number,
  more: Partial<Payment> = {},
): Payment => ({
  id: id(`p${String(unallocated)}`),
  contactId: id(contact),
  date: day(date),
  currency: company.homeCurrency,
  amount: unallocated,
  status: 'posted',
  unallocated,
  allocations: [],
  ...more,
});

interface Open {
  readonly credits?: readonly CreditNote[];
  readonly payments?: readonly Payment[];
}

const age = (
  documents: readonly Invoice[],
  { credits = [], payments = [] }: Open = {},
) =>
  agedReport({
    kind: 'aged_receivables',
    asOf,
    currency: company.homeCurrency,
    documents,
    credits,
    payments,
    names,
  });

const amountsOf = (
  documents: readonly Invoice[],
  open: Open = {},
): readonly number[] => {
  const result = age(documents, open);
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

  it('subtracts what is left of an open credit, aged from its issue date', () => {
    const credits = [
      credit('ada', due(45), 400),
      credit('ada', due(45), 0),
      credit('ada', due(45), 9, { status: 'draft' }),
      credit('ada', due(45), 9, { status: 'void' }),
    ];
    expect(amountsOf([invoice('ada', due(45), 1000)], { credits })).toEqual([
      0, 0, 600, 0, 0,
    ]);
  });

  it('subtracts the unallocated part of a posted payment, aged from its date', () => {
    const payments = [
      payment('ada', due(10), 100),
      payment('ada', due(10), 0),
      payment('ada', due(10), 9, { status: 'void' }),
      payment('ada', due(95), 1001, {
        currency: CurrencyCode.parse('EUR'),
        exchangeRate: Decimal.parse('1.5'),
      }),
    ];
    expect(amountsOf([], { payments })).toEqual([0, -100, 0, 0, -1502]);
  });

  it('leaves out a contact with nothing in any bucket, and keeps one owed money', () => {
    const result = age([invoice('ada', due(0), 50)], {
      credits: [credit('ada', due(0), 50)],
      payments: [payment('bob', due(0), 30)],
    });
    expect(result.ok && result.value.contacts).toEqual([
      {
        contactId: 'bob',
        contactName: 'Bob',
        amounts: [-30, 0, 0, 0, 0],
        total: -30,
      },
    ]);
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
