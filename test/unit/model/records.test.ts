import { describe, expect, it } from 'vitest';
import { AccountType, classificationOf } from '../../../src/model/accounts';
import { CompanyInfo } from '../../../src/model/company';
import {
  Contact,
  ContactCreate,
  ContactUpdate,
} from '../../../src/model/contacts';
import { AccountCreate, AccountUpdate } from '../../../src/model/accounts';
import { Item, ItemCreate, ItemUpdate } from '../../../src/model/items';
import { TaxRate } from '../../../src/model/tax';
import { TrackingOption } from '../../../src/model/tracking';

const newContact = {
  name: 'Maple Garden Supply',
  isCustomer: true,
  isVendor: false,
  addresses: [{ kind: 'billing', city: 'Springfield', countryCode: 'US' }],
};
const contact = { ...newContact, id: 'customer:42', status: 'active' };

describe('a record', () => {
  it('survives JSON unchanged', () => {
    const parsed = Contact.parse(contact);
    expect(JSON.parse(JSON.stringify(parsed))).toStrictEqual(contact);
  });

  it('cannot be changed', () => {
    const parsed = Contact.parse(contact);
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(Object.isFrozen(parsed.addresses)).toBe(true);
    expect(Object.isFrozen(parsed.addresses[0])).toBe(true);
  });

  it.each([
    ['null', { ...contact, email: null }],
    ['undefined', { ...contact, email: undefined }],
  ])('refuses %s for a field that is not known', (_what, value) => {
    expect(Contact.safeParse(value).success).toBe(false);
  });

  it('refuses a field that the model does not have, at any depth', () => {
    const address = { kind: 'billing', latitude: '1' };
    const extra = { ...contact, syncToken: '3' };
    const nested = { ...contact, addresses: [address] };
    expect(Contact.safeParse(extra).success).toBe(false);
    expect(Contact.safeParse(nested).success).toBe(false);
  });
});

describe('a write shape', () => {
  it('has no field that the accounting system sets', () => {
    expect(ContactCreate.safeParse(newContact).success).toBe(true);
    expect(ContactCreate.safeParse(contact).success).toBe(false);
    const item = { name: 'Rake', type: 'inventory', quantityOnHand: '4' };
    const read = { ...item, id: '7', status: 'active' };
    expect(Item.safeParse(read).success).toBe(true);
    expect(ItemCreate.safeParse(item).success).toBe(false);
  });

  it('lets an update name only what changes', () => {
    expect(ContactUpdate.parse({ phone: '555-0100' })).toEqual({
      phone: '555-0100',
    });
    expect(ContactUpdate.safeParse({ id: '43' }).success).toBe(false);
    expect(ContactUpdate.safeParse({ phone: undefined }).success).toBe(false);
  });

  it.each([
    ['an account', AccountUpdate],
    ['a contact', ContactUpdate],
    ['an item', ItemUpdate],
  ])('archives %s, or brings it back, by an update', (_what, schema) => {
    expect(schema.parse({ status: 'archived' })).toEqual({
      status: 'archived',
    });
    expect(schema.parse({ status: 'active' })).toEqual({ status: 'active' });
    expect(schema.safeParse({ status: 'deleted' }).success).toBe(false);
  });

  it('creates a record active, never archived', () => {
    const account = { name: 'Cash', type: 'bank', status: 'archived' };
    expect(AccountCreate.safeParse(account).success).toBe(false);
    expect(
      ContactCreate.safeParse({ ...newContact, status: 'active' }).success,
    ).toBe(false);
  });
});

describe('setup records that are only read', () => {
  const meta = { id: '1', status: 'active', name: 'Sales' };

  it('takes a tax rate as text, never as a number', () => {
    const rate = { ...meta, ratePercent: '8.25' };
    expect(TaxRate.parse(rate)).toEqual(rate);
    expect(TaxRate.safeParse({ ...rate, ratePercent: 8.25 }).success).toBe(
      false,
    );
  });

  it('refuses a tracking option that belongs to no category', () => {
    const option = { ...meta, categoryId: 'department' };
    expect(TrackingOption.parse(option)).toEqual(option);
    expect(TrackingOption.safeParse(meta).success).toBe(false);
  });
});

describe('CompanyInfo', () => {
  it('refuses a fiscal year that starts in month 13', () => {
    const company = {
      tenantId: 'company-1',
      name: 'Maple Garden Supply',
      homeCurrency: 'USD',
      fiscalYearStartMonth: 12,
      fiscalYearStartDay: 1,
    };
    expect(CompanyInfo.safeParse(company).success).toBe(true);
    const wrong = { ...company, fiscalYearStartMonth: 13 };
    expect(CompanyInfo.safeParse(wrong).success).toBe(false);
  });
});

describe('classificationOf', () => {
  it('puts every account type in one part of the books', () => {
    const table = AccountType.options.map(type => [
      type,
      classificationOf(type),
    ]);
    expect(Object.fromEntries(table)).toEqual({
      bank: 'asset',
      accounts_receivable: 'asset',
      current_asset: 'asset',
      inventory: 'asset',
      fixed_asset: 'asset',
      non_current_asset: 'asset',
      accounts_payable: 'liability',
      credit_card: 'liability',
      current_liability: 'liability',
      non_current_liability: 'liability',
      equity: 'equity',
      income: 'revenue',
      other_income: 'revenue',
      cost_of_sales: 'expense',
      expense: 'expense',
      other_expense: 'expense',
    });
  });
});
