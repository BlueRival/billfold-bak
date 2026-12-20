import { z } from 'zod';
import { CurrencyCode, RemoteId } from './primitives';
import { SetupChange, SetupMeta } from './shared';

export const AccountType = z.enum([
  'bank',
  'accounts_receivable',
  'current_asset',
  'inventory',
  'fixed_asset',
  'non_current_asset',
  'accounts_payable',
  'credit_card',
  'current_liability',
  'non_current_liability',
  'equity',
  'income',
  'other_income',
  'cost_of_sales',
  'expense',
  'other_expense',
]);
export type AccountType = z.infer<typeof AccountType>;

/** The part of the books that an account belongs to. */
export type AccountClassification =
  'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

const CLASSIFICATION: Readonly<Record<AccountType, AccountClassification>> = {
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
};

/** The part of the books that accounts of this type belong to. */
export function classificationOf(type: AccountType): AccountClassification {
  return CLASSIFICATION[type];
}

const AccountFields = {
  code: z.string().exactOptional(),
  name: z.string().min(1),
  description: z.string().exactOptional(),
  type: AccountType,
  currency: CurrencyCode.exactOptional(),
  parentId: RemoteId.exactOptional(),
  taxRateId: RemoteId.exactOptional(),
};

/** One account of the chart of accounts. */
export const Account = z
  .strictObject({ ...SetupMeta, ...AccountFields })
  .readonly();
export type Account = z.infer<typeof Account>;

export const AccountCreate = z.strictObject(AccountFields).readonly();
export type AccountCreate = z.infer<typeof AccountCreate>;

export const AccountUpdate = z
  .strictObject({ ...AccountFields, ...SetupChange })
  .exactPartial()
  .readonly();
export type AccountUpdate = z.infer<typeof AccountUpdate>;
