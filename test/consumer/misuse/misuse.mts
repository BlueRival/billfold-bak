// Wrong uses of billfold that must not compile. Each ends with a comment that says so, and
// lint/must-not-compile.mts checks that the compiler reports an error on each such line and
// on no other. It is type checked, never run.

import { LocalDate } from '@billfold/server';
import type {
  ContactUpdate,
  CurrencyCode,
  Invoice,
  Page,
  PaymentCreate,
  Result,
} from '@billfold/server';

export const checked: LocalDate = LocalDate.parse('2026-12-13');

export const unchecked: LocalDate = '2026-12-13'; // does not compile: nothing has checked the text

export const mixed = (currency: CurrencyCode): LocalDate => currency; // does not compile: a currency is not a date

export const change: ContactUpdate = { phone: '555-0100' };

export const cleared: ContactUpdate = { phone: undefined }; // does not compile: a field is left out, never undefined

export const unread: keyof Result<Invoice> = 'value'; // does not compile: the result can be an error

export const extra: ContactUpdate = { syncToken: '3' }; // does not compile: the model has no such field

export function edit(invoice: Invoice, page: Page<Invoice>): void {
  invoice.total = 0; // does not compile: a record cannot be changed
  page.items = []; // does not compile: nor can a page
}

export const added: keyof Invoice['lines'] = 'push'; // does not compile: nor can its lists

export const left: keyof PaymentCreate = 'unallocated'; // does not compile: only a read has it
