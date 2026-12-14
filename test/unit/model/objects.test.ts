import { describe, expect, it } from 'vitest';
import * as model from '../../../src/index';
import { RECORD_SCHEMAS } from '../../../src/model/objects';

const TYPES = Object.keys(RECORD_SCHEMAS);

describe('the table of records', () => {
  it('has every type of record but the ledger line', () => {
    const all = model.ObjectType.options.filter(type => type !== 'ledger_line');
    expect(TYPES).toEqual(all);
  });

  it('has the schemas that are named after the type', () => {
    const { create, read, update } = RECORD_SCHEMAS.vendor_credit;
    expect(read).toBe(model.VendorCredit);
    expect(create).toBe(model.VendorCreditCreate);
    expect(update).toBe(model.VendorCreditUpdate);
    expect(RECORD_SCHEMAS.credit_note.read).toBe(model.CreditNote);
    expect(RECORD_SCHEMAS.invoice.create).toBe(model.InvoiceCreate);
    expect(RECORD_SCHEMAS.bill.create).toBe(model.BillCreate);
    expect(RECORD_SCHEMAS.payment.create).toBe(model.PaymentCreate);
    expect(RECORD_SCHEMAS.bill_payment.create).toBe(model.BillPaymentCreate);
  });

  it('takes no input for what cannot be written', () => {
    const { payment, tax_rate: taxRate } = RECORD_SCHEMAS;
    expect(taxRate.create.safeParse({}).success).toBe(false);
    expect(payment.update.safeParse({}).success).toBe(false);
  });
});
