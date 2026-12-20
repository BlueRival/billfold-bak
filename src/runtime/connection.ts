import type { RecordType } from '../model/objects';
import { CompanyInfo } from '../model/company';
import type { Capabilities } from '../model/operations';
import type { CurrencyCode } from '../model/primitives';
import { ok } from '../model/result';
import type { Result } from '../model/result';
import type { CallOptions, Caller } from './call';
import { createLedger, createRecords } from './records';
import type { LedgerLines, ReadHome, Records } from './records';
import { validateAnswer } from './validate';

/** A handle to the books of one company. */
export interface Connection {
  readonly accounts: Records<'account'>;
  readonly contacts: Records<'contact'>;
  readonly items: Records<'item'>;
  readonly taxRates: Records<'tax_rate'>;
  readonly trackingCategories: Records<'tracking_category'>;
  readonly trackingOptions: Records<'tracking_option'>;
  readonly invoices: Records<'invoice'>;
  readonly creditNotes: Records<'credit_note'>;
  readonly payments: Records<'payment'>;
  readonly bills: Records<'bill'>;
  readonly vendorCredits: Records<'vendor_credit'>;
  readonly billPayments: Records<'bill_payment'>;
  readonly journalEntries: Records<'journal_entry'>;
  readonly ledgerLines: LedgerLines;
  readonly company: {
    readonly get: (options?: CallOptions) => Promise<Result<CompanyInfo>>;
  };
  /** Says what this connection can do, down to the field. The rest gives `unsupported`. */
  readonly capabilities: () => Capabilities;
}

const GET_COMPANY = 'company.get';

async function getCompany(
  caller: Caller,
  { signal }: CallOptions,
): Promise<Result<CompanyInfo>> {
  const { logger } = caller.services;
  return await caller.run({
    operation: GET_COMPANY,
    signal,
    plan: () =>
      ok({
        work: async ({ adapter, ctx }) => {
          const answer = await adapter.company.get(ctx);
          const told = { logger, operation: GET_COMPANY };
          return answer.ok
            ? validateAnswer(CompanyInfo, answer.value, told)
            : answer;
        },
      }),
  });
}

/** Reads the home currency when it is first needed. It never changes after that. */
function homeReader(caller: Caller): ReadHome {
  let home: CurrencyCode | undefined;
  return async options => {
    if (home !== undefined) {
      return ok(home);
    }
    const company = await getCompany(caller, options);
    if (!company.ok) {
      return company;
    }
    home = company.value.homeCurrency;
    return ok(home);
  };
}

export function createConnection(caller: Caller): Connection {
  const readHome = homeReader(caller);
  const records = <K extends RecordType>(type: K): Records<K> =>
    createRecords(caller, type, readHome);
  return {
    accounts: records('account'),
    contacts: records('contact'),
    items: records('item'),
    taxRates: records('tax_rate'),
    trackingCategories: records('tracking_category'),
    trackingOptions: records('tracking_option'),
    invoices: records('invoice'),
    creditNotes: records('credit_note'),
    payments: records('payment'),
    bills: records('bill'),
    vendorCredits: records('vendor_credit'),
    billPayments: records('bill_payment'),
    journalEntries: records('journal_entry'),
    ledgerLines: createLedger(caller),
    company: { get: async (options = {}) => await getCompany(caller, options) },
    capabilities: () => caller.capabilities,
  };
}
