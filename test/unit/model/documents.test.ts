import { describe, expect, it } from 'vitest';
import {
  Bill,
  CreditNoteCreate,
  Invoice,
  InvoiceCreate,
  InvoiceUpdate,
} from '../../../src/model/documents';

const line = { description: 'Garden rake', amount: 2500, tracking: [] };
const newInvoice = {
  contactId: 'customer:42',
  issueDate: '2026-12-13',
  dueDate: '2027-01-12',
  currency: 'USD',
  taxMode: 'exclusive',
  lines: [line],
  post: true,
};
const { post: _post, ...fields } = newInvoice;
const invoice = {
  ...fields,
  id: 'inv-1',
  status: 'open',
  lines: [{ ...line, id: '1' }],
  subtotal: 2500,
  taxTotal: 200,
  total: 2700,
  balance: 2700,
};

describe('documents', () => {
  it('reads an invoice and a bill with the same fields', () => {
    expect(Invoice.parse(invoice)).toEqual(invoice);
    expect(Bill.parse(invoice)).toEqual(invoice);
  });

  it('creates an invoice', () => {
    expect(InvoiceCreate.parse(newInvoice)).toEqual(newInvoice);
  });

  it.each([
    ['no lines', { lines: [] }],
    ['an amount in cents and a half', { lines: [{ ...line, amount: 0.5 }] }],
    ['a total, which the accounting system works out', { total: 2700 }],
    ['a status in place of post', { status: 'open' }],
    ['allocations, which belong to a credit', { allocations: [] }],
    ['an id on a line', { lines: [{ ...line, id: '1' }] }],
  ])('refuses to create an invoice with %s', (_what, change) => {
    const input = { ...newInvoice, ...change };
    expect(InvoiceCreate.safeParse(input).success).toBe(false);
  });

  it('refuses to create an invoice without a currency', () => {
    const { currency: _currency, ...input } = newInvoice;
    expect(InvoiceCreate.safeParse(input).success).toBe(false);
  });

  it('creates a credit note with what it is used for, and no due date', () => {
    const { dueDate: _dueDate, ...rest } = newInvoice;
    const credit = {
      ...rest,
      allocations: [{ documentId: 'inv-1', amount: 2500 }],
    };
    expect(CreditNoteCreate.parse(credit)).toEqual(credit);
    expect(CreditNoteCreate.parse(rest)).toEqual(rest);
    const dated = { ...credit, dueDate: '2027-01-12' };
    expect(CreditNoteCreate.safeParse(dated).success).toBe(false);
  });

  it('updates one field, and never removes every line', () => {
    expect(InvoiceUpdate.parse({ memo: 'Thanks' })).toEqual({ memo: 'Thanks' });
    expect(InvoiceUpdate.safeParse({ lines: [] }).success).toBe(false);
  });
});
