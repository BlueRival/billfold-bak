import type { RecordType } from '../../model/objects';
import type { Connection } from '../../runtime/connection';
import type { Issue } from '../../runtime/enforce';
import { archiveMade } from './archive';
import { Findings } from './findings';
import type { Fields } from './record';
import { checkLedger, checkReads, listAll, nextRun } from './reads';
import { checkErrors, checkNoLedger, checkUnlisted } from './refusals';
import { Session, can, subjectOf } from './session';
import { checkWrites } from './writes';

/** In the order that they need each other: a payment needs an invoice, which needs a contact. */
const TYPES: readonly RecordType[] = [
  'tax_rate',
  'tracking_category',
  'tracking_option',
  'account',
  'contact',
  'item',
  'invoice',
  'bill',
  'credit_note',
  'vendor_credit',
  'payment',
  'bill_payment',
  'journal_entry',
];
const SETUP = TYPES.slice(0, 6);

export interface ClientSuiteSetup {
  /** Opens the books of a test company. The suite writes records into it. */
  readonly open: () => Promise<Connection>;
}

const isInUse = ({ status }: Fields): boolean => status !== 'archived';

/**
 * Reads what the samples can name: every setup record in use, and what cannot be created. The
 * run is numbered after the archived records too, because a system may refuse a name that an
 * archived record holds, and each run archives what it made.
 */
async function load(session: Session): Promise<void> {
  const named: Fields[] = [];
  for (const type of TYPES) {
    const subject = subjectOf(session, type);
    const isNeeded = SETUP.includes(type) || !can(subject, 'create');
    if (isNeeded && can(subject, 'list')) {
      const records = await listAll(subject, { includeArchived: true });
      session.remember(type, records.filter(isInUse));
      named.push(...records);
    }
  }
  session.startRun(nextRun(named));
}

async function checkAll(session: Session): Promise<void> {
  for (const subject of TYPES.map(type => subjectOf(session, type))) {
    await checkWrites(subject);
    await checkReads(subject);
    await checkUnlisted(subject);
    await checkErrors(subject);
  }
  await checkLedger(session);
  await checkNoLedger(session);
}

/**
 * Uses a connection the way any client can, and gives the faults that it finds. It uses
 * everything that the connection lists, reads back what it wrote, tries what is not listed, and
 * causes each error that a client can cause. It is the same for every connector.
 */
export async function runClientSuite({
  open,
}: ClientSuiteSetup): Promise<readonly Issue[]> {
  const books = await open();
  const findings = new Findings();
  const company = findings.expectOk('company.get', await books.company.get());
  if (company === undefined) {
    return findings.issues;
  }
  const session = new Session({ books, home: company.homeCurrency, findings });
  await load(session);
  await checkAll(session);
  await archiveMade(session, TYPES);
  return findings.issues;
}
