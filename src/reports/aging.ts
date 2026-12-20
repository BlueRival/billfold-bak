import type { CreditNote, Invoice } from '../model/documents';
import { createError } from '../model/errors';
import { digitsOf } from '../model/money';
import type { Payment } from '../model/payments';
import type {
  CurrencyCode,
  Decimal,
  LocalDate,
  MinorAmount,
  RemoteId,
} from '../model/primitives';
import type { AgedReport, AgingBucket } from '../model/reports';
import { err, ok } from '../model/result';
import type { Result } from '../model/result';

// Aging as of a day, from what is open on it: documents, credits and unallocated payments
// (architecture.md section 6).

/** The same buckets for every connection: not yet due, 1-30, 31-60, 61-90 and over 90 days past due. */
export const BUCKETS: readonly AgingBucket[] = [
  { fromDays: 0, toDays: 0 },
  { fromDays: 1, toDays: 30 },
  { fromDays: 31, toDays: 60 },
  { fromDays: 61, toDays: 90 },
  { fromDays: 91 },
];

/** What every aged report is laid out with. */
interface Layout {
  readonly kind: AgedReport['kind'];
  readonly asOf: LocalDate;
  /** The company's home currency. */
  readonly currency: CurrencyCode;
  /** The name of each contact. */
  readonly names: ReadonlyMap<RemoteId, string>;
}

/** What an aged report is computed from. */
export interface AgingSource extends Layout {
  /** Invoices for receivables, bills for payables. A bill has the same type as an invoice. */
  readonly documents: readonly Invoice[];
  /** Credit notes for receivables, vendor credits for payables. What is left counts against the contact. */
  readonly credits: readonly CreditNote[];
  /** Payments for receivables, bill payments for payables. The unallocated part counts against the contact. */
  readonly payments: readonly Pick<
    Payment,
    | 'contactId'
    | 'date'
    | 'currency'
    | 'exchangeRate'
    | 'status'
    | 'unallocated'
  >[];
}

/** Something open on a contact's account: an amount in its own currency, aged from a day. */
interface Open {
  readonly contactId: RemoteId;
  readonly from: LocalDate;
  readonly amount: MinorAmount;
  readonly currency: CurrencyCode;
  readonly rate: Decimal | undefined;
}

/** What a vendor gives for one contact: one amount for each of the buckets. */
export interface GivenAging {
  readonly contactId: RemoteId;
  readonly amounts: readonly MinorAmount[];
}

/** An aged report that a vendor made. */
export interface GivenAgingSource extends Layout {
  readonly contacts: readonly GivenAging[];
}

interface Aged {
  readonly contactId: RemoteId;
  readonly bucket: number;
  readonly amount: MinorAmount;
}

const DAY = 86_400_000;

const daysPast = (due: LocalDate, asOf: LocalDate): number =>
  Math.round((Date.parse(asOf) - Date.parse(due)) / DAY);

/** The bucket a number of days past due falls in. Not yet due counts as 0. */
const bucketOf = (days: number): number =>
  BUCKETS.findLastIndex(({ fromDays }) => Math.max(days, 0) >= fromDays);

const ten = (power: number): bigint => 10n ** BigInt(power);

/** The amount times the rate, in the digits of the home currency, rounded half away from zero. */
function convert(
  amount: MinorAmount,
  rate: string,
  digits: { readonly from: number; readonly to: number },
): MinorAmount {
  const point = rate.indexOf('.');
  const places = point < 0 ? 0 : rate.length - point - 1;
  const top = BigInt(amount) * BigInt(rate.replace('.', '')) * ten(digits.to);
  const bottom = ten(places + digits.from);
  const sign = top < 0n ? -1n : 1n;
  const size = top * sign;
  const rounded = (size + bottom / 2n) / bottom;
  return Number(rounded * sign);
}

/** The amount in the home currency, or nothing when it cannot be known. */
function homeAmount(open: Open, home: CurrencyCode): MinorAmount | undefined {
  if (open.currency === home) {
    return open.amount;
  }
  const from = digitsOf(open.currency);
  const to = digitsOf(home);
  return from === undefined || to === undefined || open.rate === undefined
    ? undefined
    : convert(open.amount, open.rate, { from, to });
}

const isOpen = ({ status, balance }: Invoice | CreditNote): boolean =>
  status === 'open' && balance !== 0;

type Item = Pick<Open, 'contactId' | 'currency'> & {
  readonly exchangeRate?: Decimal;
};

/** One amount open against a contact, aged from `from`. */
const openAt = (item: Item, from: LocalDate, amount: MinorAmount): Open => ({
  contactId: item.contactId,
  from,
  amount,
  currency: item.currency,
  rate: item.exchangeRate,
});

/** What is open: documents from their due date, credits and payments as amounts against the contact. */
function openOf({
  documents,
  credits,
  payments,
}: AgingSource): readonly Open[] {
  const owed = documents
    .filter(isOpen)
    .map(one => openAt(one, one.dueDate ?? one.issueDate, one.balance));
  const credited = credits
    .filter(isOpen)
    .map(one => openAt(one, one.issueDate, -one.balance));
  const paid = payments
    .filter(
      ({ status, unallocated }) => status === 'posted' && unallocated !== 0,
    )
    .map(one => openAt(one, one.date, -one.unallocated));
  return [...owed, ...credited, ...paid];
}

/** Each open amount, in its bucket and the home currency. */
function ageAll(source: AgingSource): Result<readonly Aged[]> {
  const aged = openOf(source).map(open => ({
    contactId: open.contactId,
    bucket: bucketOf(daysPast(open.from, source.asOf)),
    amount: homeAmount(open, source.currency),
  }));
  const known = aged.flatMap(({ amount, ...rest }) =>
    amount === undefined ? [] : [{ ...rest, amount }],
  );
  return known.length === aged.length
    ? ok(known)
    : err(createError('response_invalid'));
}

const sumBy = (aged: readonly Aged[]): readonly MinorAmount[] =>
  BUCKETS.map((_, bucket) =>
    aged
      .filter(entry => entry.bucket === bucket)
      .reduce((sum, entry) => sum + entry.amount, 0),
  );

/** One row for each contact with something in a bucket, in name order. A contact with no name is refused. */
function contactsOf(
  aged: readonly Aged[],
  names: ReadonlyMap<RemoteId, string>,
): Result<AgedReport['contacts']> {
  const ids = [...new Set(aged.map(entry => entry.contactId))];
  const rows = ids.flatMap(contactId => {
    const contactName = names.get(contactId);
    const amounts = sumBy(aged.filter(entry => entry.contactId === contactId));
    const total = amounts.reduce((sum, amount) => sum + amount, 0);
    return contactName === undefined
      ? []
      : [{ contactId, contactName, amounts, total }];
  });
  return rows.length === ids.length
    ? ok(
        rows
          .filter(({ amounts }) => amounts.some(amount => amount !== 0))
          .toSorted((a, b) => a.contactName.localeCompare(b.contactName)),
      )
    : err(createError('response_invalid'));
}

/**
 * What each contact owes or is owed on `asOf`, by how far past due, in the home currency. A
 * foreign balance with no rate is refused.
 */
export function agedReport(source: AgingSource): Result<AgedReport> {
  const aged = ageAll(source);
  return aged.ok ? layout(source, aged.value) : aged;
}

/** The report, with rows named and in name order, and totals added up. */
function layout(source: Layout, aged: readonly Aged[]): Result<AgedReport> {
  const contacts = contactsOf(aged, source.names);
  if (!contacts.ok) {
    return contacts;
  }
  return ok({
    kind: source.kind,
    currency: source.currency,
    asOf: source.asOf,
    buckets: BUCKETS,
    contacts: contacts.value,
    totals: sumBy(aged),
  });
}

/**
 * The aged report a vendor made, laid out like a computed one. Another number of buckets, or two
 * rows for one contact, is refused.
 */
export function agedFromVendor(source: GivenAgingSource): Result<AgedReport> {
  const { contacts } = source;
  const fits = contacts.every(
    ({ amounts }) => amounts.length === BUCKETS.length,
  );
  const unique = new Set(contacts.map(({ contactId }) => contactId));
  if (!fits || unique.size !== contacts.length) {
    return err(createError('response_invalid'));
  }
  const aged = contacts.flatMap(({ contactId, amounts }) =>
    amounts.flatMap((amount, bucket) =>
      amount === 0 ? [] : [{ contactId, bucket, amount }],
    ),
  );
  return layout(source, aged);
}
