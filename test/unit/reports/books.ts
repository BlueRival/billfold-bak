import type { Account, AccountType } from '../../../src/model/accounts';
import type { CompanyInfo } from '../../../src/model/company';
import type { LedgerLine } from '../../../src/model/journals';
import {
  CurrencyCode,
  LocalDate,
  RemoteId,
  TenantId,
} from '../../../src/model/primitives';

// A small company whose fiscal year starts on 1 July, with known totals across two fiscal years.
//
// Fiscal year one, 2025-07-01 to 2026-06-30: capital 1000.00, a sale of 500.00 on credit, cost of
// sales 200.00 on credit, rent 100.00. Net income 200.00.
// Fiscal year two, to 2026-12-31: a cash sale 300.00, interest 10.00, a bank fee 5.00, and the
// vendor is paid 200.00. Net income 305.00.

export const id = (text: string): RemoteId => RemoteId.parse(text);
export const day = (text: string): LocalDate => LocalDate.parse(text);

const account = (key: string, type: AccountType): Account => ({
  id: id(key),
  name: key,
  type,
  status: 'active',
});

export const accounts: readonly Account[] = [
  { ...account('bank', 'bank'), code: '1000' },
  account('receivables', 'accounts_receivable'),
  account('payables', 'accounts_payable'),
  account('capital', 'equity'),
  account('sales', 'income'),
  account('cost', 'cost_of_sales'),
  account('rent', 'expense'),
  account('interest', 'other_income'),
  account('fees', 'other_expense'),
];

export const company: CompanyInfo = {
  tenantId: TenantId.parse('t1'),
  name: 'Example Books',
  homeCurrency: CurrencyCode.parse('USD'),
  fiscalYearStartMonth: 7,
  fiscalYearStartDay: 1,
};

let count = 0;

const post = (
  date: string,
  debit: string,
  credit: string,
  amount: number,
): readonly LedgerLine[] => {
  count += 1;
  const line = {
    sourceType: 'journal_entry' as const,
    sourceId: id(`j${String(count)}`),
    date: day(date),
    amount,
    currency: company.homeCurrency,
    homeAmount: amount,
    tracking: [],
  };
  return [
    {
      ...line,
      id: id(`j${String(count)}d`),
      accountId: id(debit),
      side: 'debit',
    },
    {
      ...line,
      id: id(`j${String(count)}c`),
      accountId: id(credit),
      side: 'credit',
    },
  ];
};

export const lines: readonly LedgerLine[] = [
  ...post('2025-07-01', 'bank', 'capital', 100000),
  ...post('2025-08-15', 'receivables', 'sales', 50000),
  ...post('2025-09-01', 'cost', 'payables', 20000),
  ...post('2026-03-01', 'rent', 'bank', 10000),
  ...post('2026-07-01', 'bank', 'sales', 30000),
  ...post('2026-08-01', 'bank', 'interest', 1000),
  ...post('2026-09-01', 'fees', 'bank', 500),
  ...post('2026-10-01', 'payables', 'bank', 20000),
];
