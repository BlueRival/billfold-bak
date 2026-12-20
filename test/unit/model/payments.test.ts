import { describe, expect, it } from 'vitest';
import {
  BillPayment,
  BillPaymentCreate,
  Payment,
  PaymentCreate,
} from '../../../src/model/payments';

type Allocation = {
  readonly documentType: string;
  readonly documentId: string;
  readonly amount: number;
};
const to = (documentType: string, amount: number): Allocation => ({
  documentType,
  documentId: 'doc-1',
  amount,
});
const payment = (...allocations: readonly Allocation[]) => ({
  contactId: 'contact-1',
  date: '2026-12-13',
  currency: 'USD',
  amount: 1000,
  allocations,
});
const recorded = (...allocations: readonly Allocation[]) => ({
  ...payment(...allocations),
  id: 'pay-1',
  status: 'posted',
  unallocated: 0,
});

describe('PaymentCreate', () => {
  it.each([
    ['no allocation', payment()],
    ['part of the amount', payment(to('invoice', 400))],
    ['all of it', payment(to('invoice', 400), to('invoice', 600))],
  ])('accepts %s', (_what, input) => {
    expect(PaymentCreate.parse(input)).toEqual(input);
  });

  it('refuses allocations that come to more than the amount', () => {
    const input = payment(to('invoice', 400), to('invoice', 601));
    expect(PaymentCreate.safeParse(input).error?.issues).toEqual([
      {
        code: 'custom',
        path: ['allocations'],
        message: 'The allocations come to more than the amount of the payment.',
      },
    ]);
  });

  it('names the allocation of the wrong kind', () => {
    const input = payment(to('invoice', 1), to('bill', 1));
    expect(PaymentCreate.safeParse(input).error?.issues).toMatchObject([
      { path: ['allocations', 1, 'documentType'] },
    ]);
  });
});

describe('the two kinds of payment', () => {
  it.each([
    ['invoice', true],
    ['credit_note', true],
    ['bill', false],
    ['vendor_credit', false],
  ])('a payment for %s is from a customer: %s', (kind, fromCustomer) => {
    const input = payment(to(kind, 1));
    const read = recorded(to(kind, 1));
    expect(PaymentCreate.safeParse(input).success).toBe(fromCustomer);
    expect(Payment.safeParse(read).success).toBe(fromCustomer);
    expect(BillPaymentCreate.safeParse(input).success).toBe(!fromCustomer);
    expect(BillPayment.safeParse(read).success).toBe(!fromCustomer);
  });
});
