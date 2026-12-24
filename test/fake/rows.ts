import { z } from 'zod';
import type { JsonValue } from '../../src/contract/http';
import type { RecordType } from '../../src/model/objects';

/** One record as the fake accounting system keeps it, or as it shows it. */
export type Row = Readonly<Record<string, JsonValue>>;
export const Row = z.record(z.string(), z.json()).readonly();

export interface Kept {
  readonly type: RecordType;
  readonly id: string;
  readonly state: 'active' | 'archived' | 'draft' | 'posted' | 'void';
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly fields: Row;
}

const SETUP: readonly RecordType[] = [
  'account',
  'contact',
  'item',
  'tax_rate',
  'tracking_category',
  'tracking_option',
];
const PAYMENTS: readonly RecordType[] = ['payment', 'bill_payment'];

export const isSetup = (type: RecordType): boolean => SETUP.includes(type);
const isPayment = (type: RecordType): boolean => PAYMENTS.includes(type);

/** What the sums need of a document or a payment. */
const Sums = z.object({
  amount: z.number().default(0),
  taxMode: z.string().default('exclusive'),
  lines: z
    .array(
      z.object({
        amount: z.number(),
        taxAmount: z.number().default(0),
        itemId: z.string().optional(),
      }),
    )
    .default([]),
  allocations: z
    .array(z.object({ documentId: z.string(), amount: z.number() }))
    .default([]),
});

/** A row without one of its fields. */
export const omit = (row: Row, name: string): Row =>
  Object.fromEntries(Object.entries(row).filter(([key]) => key !== name));

const add = (numbers: readonly number[]): number =>
  numbers.reduce((sum, one) => sum + one, 0);

export const allocationsOf = (
  fields: Row,
): z.infer<typeof Sums>['allocations'] => Sums.parse(fields).allocations;

/** The items that the lines of a document name. */
export const itemsOf = (fields: Row): readonly string[] =>
  Sums.parse(fields).lines.flatMap(({ itemId }) =>
    itemId === undefined ? [] : [itemId],
  );

const Sold = z.object({
  sales: z.object({ accountId: z.undefined().optional() }),
});

/** Whether an item is sold and names no account for it. */
export const isUnaccounted = (item: Row): boolean =>
  Sold.safeParse(item).success;

/** What a document comes to, or a payment. */
function totalsOf({ type, fields }: Kept) {
  const { amount, lines, taxMode } = Sums.parse(fields);
  if (isPayment(type)) {
    return { total: amount, taxTotal: 0 };
  }
  const taxTotal = add(lines.map(line => line.taxAmount));
  const sum = add(lines.map(line => line.amount));
  return { total: taxMode === 'inclusive' ? sum : sum + taxTotal, taxTotal };
}

/** What nothing has paid or used yet. */
export function balanceOf(one: Kept, all: readonly Kept[]): number {
  const inUse = all.filter(({ state }) => state === 'posted');
  const paid = inUse
    .flatMap(({ fields }) => allocationsOf(fields))
    .filter(({ documentId }) => documentId === one.id)
    .map(({ amount }) => amount);
  const used = allocationsOf(one.fields).map(({ amount }) => amount);
  return totalsOf(one).total - add(paid) - add(used);
}

const Lines = z.array(Row).readonly();

/** Gives each line an id of its own. */
function withLineIds({ id, fields }: Kept): Row {
  const lines = Lines.safeParse(fields['lines']);
  return lines.success
    ? {
        lines: lines.data.map((line, index) => ({
          ...line,
          id: `${id}-${String(index + 1)}`,
        })),
      }
    : {};
}

/** The fields that the fake accounting system works out. */
function workedOut(one: Kept, all: readonly Kept[]): Row {
  const { type, state } = one;
  if (isSetup(type) || type === 'journal_entry') {
    return { status: state };
  }
  const balance = balanceOf(one, all);
  if (isPayment(type)) {
    return { status: state, unallocated: balance };
  }
  const { total, taxTotal } = totalsOf(one);
  const inUse = balance === 0 ? 'closed' : 'open';
  const status = state === 'posted' ? inUse : state;
  return { status, total, taxTotal, subtotal: total - taxTotal, balance };
}

/** A record as the fake accounting system shows it. */
export function show(one: Kept, all: readonly Kept[]): Row {
  const { type, id, version, createdAt, updatedAt, fields } = one;
  const isCredit = type === 'credit_note' || type === 'vendor_credit';
  return {
    ...(isCredit ? { allocations: [] } : {}),
    ...fields,
    ...withLineIds(one),
    ...workedOut(one, all),
    id,
    version: String(version),
    createdAt,
    updatedAt,
  };
}

/** What a line posts: its amount to its account, and its tax to the account for tax. */
function postingsOf(line: Row): readonly Row[] {
  const { taxAmount } = line;
  const own = omit(omit(line, 'taxRateId'), 'taxAmount');
  const tax = {
    ...own,
    id: `${z.string().parse(line['id'])}-tax`,
    accountId: 'tax-owed',
    amount: taxAmount ?? 0,
  };
  return taxAmount === undefined ? [own] : [own, tax];
}

/** The lines of the ledger that the journal entries in the books make. */
export function ledgerOf(all: readonly Kept[]): readonly Row[] {
  return all
    .filter(({ type, state }) => type === 'journal_entry' && state === 'posted')
    .flatMap(entry => {
      const { date = '', currency = '' } = entry.fields;
      const lines = Lines.parse(withLineIds(entry)['lines']);
      return lines.flatMap(postingsOf).map(posting => ({
        ...posting,
        homeAmount: posting['amount'] ?? 0,
        sourceType: 'journal_entry',
        sourceId: entry.id,
        date,
        currency,
      }));
    });
}
