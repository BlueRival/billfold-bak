import { describe, expect, it } from 'vitest';
import {
  JournalEntryCreate,
  JournalEntryUpdate,
  LedgerLine,
} from '../../../src/model/journals';

type Line = {
  readonly accountId: string;
  readonly side: string;
  readonly amount: number;
  readonly tracking: readonly string[];
};
const line = (side: string, amount: number): Line => ({
  accountId: 'account-1',
  side,
  amount,
  tracking: [],
});
const entry = (...lines: readonly Line[]) => ({
  date: '2026-12-13',
  currency: 'USD',
  post: true,
  lines,
});

describe('JournalEntryCreate', () => {
  it('accepts debits that equal credits over several lines', () => {
    const input = entry(
      line('debit', 700),
      line('debit', 300),
      line('credit', 1000),
    );
    expect(JournalEntryCreate.parse(input)).toEqual(input);
  });

  it('refuses debits that differ from credits by one', () => {
    const input = entry(line('debit', 1000), line('credit', 999));
    expect(JournalEntryCreate.safeParse(input).error?.issues).toEqual([
      {
        code: 'custom',
        path: ['lines'],
        message: 'The debits and the credits must come to the same amount.',
      },
    ]);
  });

  it.each([
    ['no lines', entry()],
    ['one line', entry(line('debit', 5))],
    ['amounts of zero', entry(line('debit', 0), line('credit', 0))],
    ['amounts below zero', entry(line('debit', -5), line('credit', -5))],
  ])('refuses %s', (_what, input) => {
    expect(JournalEntryCreate.safeParse(input).success).toBe(false);
  });

  it('refuses totals too large to compare exactly', () => {
    const largest = Number.MAX_SAFE_INTEGER;
    const input = entry(
      line('debit', largest),
      line('debit', 1),
      line('debit', 1),
      line('credit', largest),
      line('credit', 1),
    );
    expect(JournalEntryCreate.safeParse(input).success).toBe(false);
  });
});

describe('JournalEntryUpdate', () => {
  it('checks the lines only when they are given', () => {
    const uneven = [line('debit', 5), line('credit', 4)];
    const even = [line('debit', 5), line('credit', 5)];
    expect(JournalEntryUpdate.safeParse({ memo: 'Rent' }).success).toBe(true);
    expect(JournalEntryUpdate.safeParse({ lines: even }).success).toBe(true);
    expect(JournalEntryUpdate.safeParse({ lines: uneven }).success).toBe(false);
  });
});

describe('LedgerLine', () => {
  it('accepts an amount of zero, as a difference in exchange rates can have', () => {
    const posting = {
      ...line('debit', 0),
      id: 'journal-1:1',
      sourceType: 'journal_entry',
      date: '2026-12-13',
      currency: 'EUR',
      homeAmount: 12,
    };
    expect(LedgerLine.parse(posting)).toEqual(posting);
  });
});
