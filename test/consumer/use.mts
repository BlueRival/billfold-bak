// A user's file that loads billfold with import. It is type checked, never run.

import {
  CurrencyCode,
  InvoiceCreate,
  LocalDate,
  fromMinorUnits,
  toMinorUnits,
} from 'billfold';
import type { BillfoldError, Invoice, Page, Report, Result } from 'billfold';

// The text and the numbers of a record are plain strings and numbers to a reader.
const date: LocalDate = LocalDate.parse('2026-12-13');
const text: string = date;
const currency: CurrencyCode = CurrencyCode.parse('USD');

// A field that may be absent is left out, or read as possibly undefined.
export const describe = (invoice: Invoice): string =>
  `${invoice.number ?? 'no number'} ${invoice.status} ${text}`;

export const isIn = (invoice: Invoice): boolean =>
  invoice.currency === currency;

export const create = (contactId: Invoice['contactId']): InvoiceCreate => ({
  contactId,
  issueDate: date,
  currency,
  taxMode: 'none',
  lines: [{ amount: 1250, tracking: [] }],
  post: false,
});

// One test of `ok` tells the value from the error.
export const first = (
  result: Result<Page<Invoice>>,
): Invoice | BillfoldError | undefined =>
  result.ok ? result.value.items[0] : result.error;

// `kind` tells one report from another.
export const netIncome = (report: Report): readonly number[] =>
  report.kind === 'profit_and_loss' ? report.netIncome : [];

console.error(InvoiceCreate.safeParse({}).success);

// An amount is shown from a record, and read from what a person typed.
export const show = (invoice: Invoice): string | undefined => {
  const shown = fromMinorUnits(invoice.total, invoice.currency);
  return shown.ok ? shown.value : undefined;
};

export const read = (typed: string): Result<number> =>
  toMinorUnits(typed, currency);
