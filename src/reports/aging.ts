import type { Invoice } from '../model/documents';
import { createError } from '../model/errors';
import { digitsOf } from '../model/money';
import type {
  CurrencyCode,
  LocalDate,
  MinorAmount,
  RemoteId,
} from '../model/primitives';
import type { AgedReport, AgingBucket } from '../model/reports';
import { err, ok } from '../model/result';
import type { Result } from '../model/result';

// Aging as of a day, from the documents that are open on it (architecture.md section 6).

/** The same buckets for every connection: not yet due, 1-30, 31-60, 61-90 and over 90 days past due. */
export const BUCKETS: readonly AgingBucket[] = [
  { fromDays: 0, toDays: 0 },
  { fromDays: 1, toDays: 30 },
  { fromDays: 31, toDays: 60 },
  { fromDays: 61, toDays: 90 },
  { fromDays: 91 },
];

/** What an aged report is made from. */
export interface AgingSource {
  readonly kind: AgedReport['kind'];
  readonly asOf: LocalDate;
  /** The company's home currency. */
  readonly currency: CurrencyCode;
  /** Invoices for receivables, bills for payables. A bill has the same type as an invoice. */
  readonly documents: readonly Invoice[];
  /** The name of each contact. */
  readonly names: ReadonlyMap<RemoteId, string>;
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

/** The balance in the home currency, or nothing when it cannot be known. */
function homeAmount(
  document: Invoice,
  home: CurrencyCode,
): MinorAmount | undefined {
  if (document.currency === home) {
    return document.balance;
  }
  const from = digitsOf(document.currency);
  const to = digitsOf(home);
  const rate = document.exchangeRate;
  return from === undefined || to === undefined || rate === undefined
    ? undefined
    : convert(document.balance, rate, { from, to });
}

/** Each open document with a balance, in its bucket and the home currency. */
function ageAll({
  asOf,
  currency,
  documents,
}: AgingSource): Result<readonly Aged[]> {
  const aged = documents
    .filter(({ status, balance }) => status === 'open' && balance !== 0)
    .map(document => ({
      contactId: document.contactId,
      bucket: bucketOf(daysPast(document.dueDate ?? document.issueDate, asOf)),
      amount: homeAmount(document, currency),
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

/** One row for each contact, in name order. A contact with no name is refused. */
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
    ? ok(rows.toSorted((a, b) => a.contactName.localeCompare(b.contactName)))
    : err(createError('response_invalid'));
}

/**
 * What each contact owes or is owed on `asOf`, by how far past due, in the home currency. A
 * foreign balance with no rate is refused.
 */
export function agedReport(source: AgingSource): Result<AgedReport> {
  const aged = ageAll(source);
  if (!aged.ok) {
    return aged;
  }
  const contacts = contactsOf(aged.value, source.names);
  if (!contacts.ok) {
    return contacts;
  }
  return ok({
    kind: source.kind,
    currency: source.currency,
    asOf: source.asOf,
    buckets: BUCKETS,
    contacts: contacts.value,
    totals: sumBy(aged.value),
  });
}
