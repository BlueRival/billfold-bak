// Uses every operation that reads the books.

import { z } from 'zod';
import type { ListQuery, Page } from '../../model/operations';
import type { Result } from '../../model/result';
import type { Findings } from './findings';
import { Fields, findDifferences, toFields } from './record';
import { can, hasLedger, idOf, textIn } from './session';
import type { Session, Subject } from './session';

/** Reads every record that a call gives, up to its end or its first error. */
async function readAll<T>(
  findings: Findings,
  path: string,
  records: AsyncGenerator<Result<T>, void, undefined>,
): Promise<readonly T[]> {
  const found: T[] = [];
  for await (const record of records) {
    const value = findings.expectOk(path, record);
    if (value !== undefined) {
      found.push(value);
    }
  }
  return found;
}

/** Every record of one type that is in use, and with the query the archived ones too. */
export async function listAll(
  { session, type, part }: Subject,
  query: ListQuery = {},
): Promise<readonly Fields[]> {
  return await readAll(session.findings, `${type}.list`, part.all(query));
}

const NAMED = /^Billfold test ([0-9]+)-/;

/** The number of the next run: one more than the highest that a record is named after. */
export function nextRun(records: readonly Fields[]): number {
  const runs = records.map(record =>
    Number(NAMED.exec(textIn(record, 'name'))?.[1] ?? 0),
  );
  // A spread of many thousands of numbers into Math.max does not fit on the stack.
  return runs.reduce((most, run) => Math.max(most, run), 0) + 1;
}

/** Checks that a second page goes on where the first one ended. */
async function checkPages<T extends { readonly id?: string }>(
  findings: Findings,
  path: string,
  list: (query: { readonly cursor?: string }) => Promise<Result<Page<T>>>,
): Promise<void> {
  const first = findings.expectOk(path, await list({}));
  if (first?.nextCursor === undefined) {
    return;
  }
  const cursor = first.nextCursor;
  const second = findings.expectOk(path, await list({ cursor }));
  const ids = new Set(first.items.map(({ id }) => id));
  if (second?.items.some(({ id }) => ids.has(id)) === true) {
    findings.add(path, 'The second page has a record of the first page.');
  }
}

async function checkModified(
  { session, type, part, table }: Subject,
  record: Fields,
): Promise<void> {
  const { findings } = session;
  const path = `${type}.list.modifiedSince`;
  const since = textIn(record, 'updatedAt');
  if (since === '') {
    findings.add(path, 'The records have no time of their last change.');
    return;
  }
  const query = { modifiedSince: since };
  const found = await readAll(findings, path, part.all(query));
  if (!found.some(one => idOf(one) === idOf(record))) {
    findings.add(path, 'A record that was changed at that time is missing.');
  }
  const isOlder = (one: Fields): boolean =>
    Date.parse(textIn(one, 'updatedAt')) < Date.parse(since);
  if (table.modifiedSince === 'reliable' && found.some(isOlder)) {
    findings.add(path, 'A record that was not changed since is listed.');
  }
}

const Entry = z.object({
  lines: z.array(
    z.object({
      side: z.string(),
      amount: z.number(),
      taxAmount: z.number().default(0),
    }),
  ),
});

/** Whether the debits of a journal entry, with their tax, are as much as its credits with theirs. */
function isBalanced(entry: Fields): boolean {
  const sum = Entry.parse(entry).lines.reduce(
    (all, { side, amount, taxAmount }) =>
      all + (side === 'debit' ? 1 : -1) * (amount + taxAmount),
    0,
  );
  return sum === 0;
}

/** Checks which records a list has, and that they are sound. */
function checkListed(
  { session, type }: Subject,
  found: readonly Fields[],
): void {
  const { findings } = session;
  const path = `${type}.list`;
  const ids = new Set(found.map(idOf));
  if (session.known(type).some(record => !ids.has(idOf(record)))) {
    findings.add(path, 'A record that is in the books is missing.');
  }
  if (found.some(({ status }) => status === 'archived')) {
    findings.add(path, 'An archived record is listed without being asked for.');
  }
  if (type === 'journal_entry' && !found.every(isBalanced)) {
    findings.add(
      path,
      'The debits and credits of an entry differ, with their tax.',
    );
  }
}

async function checkList(subject: Subject): Promise<void> {
  const { session, type, part, table } = subject;
  const { findings } = session;
  const path = `${type}.list`;
  const found = await listAll(subject);
  checkListed(subject, found);
  await checkPages(
    findings,
    `${path}.cursor`,
    async query => await part.list({ ...query, pageSize: 1 }),
  );
  const last = session.known(type).at(-1) ?? found.at(-1);
  if (last !== undefined && table.modifiedSince !== 'none') {
    await checkModified(subject, last);
  }
  if (last !== undefined && can(subject, 'get')) {
    await checkGet(subject, found);
  }
}

/** Checks that a record is the same in the list and on its own. */
async function checkGet(
  { session, type, part, table }: Subject,
  found: readonly Fields[],
): Promise<void> {
  const { findings } = session;
  for (const listed of found.slice(-1)) {
    const read = findings.expectOk(`${type}.get`, await part.get(idOf(listed)));
    if (read !== undefined) {
      const issues = findDifferences(listed, read, table);
      findings.addAll(`${type}.list`, issues);
    }
  }
}

/** Uses every operation that reads records of one type. */
export async function checkReads(subject: Subject): Promise<void> {
  if (can(subject, 'list')) {
    await checkList(subject);
  }
}

const postingOf = ({ accountId, side, amount }: Fields): string =>
  JSON.stringify([accountId, side, amount]);

/** Whether the ledger lines are those of the entry, with at most one more for each line with tax. */
function isPosted(lines: readonly Fields[], own: readonly Fields[]): boolean {
  const taxed = lines.filter(({ taxAmount }) => taxAmount !== undefined);
  const left = own.map(postingOf);
  for (const posting of lines.map(postingOf)) {
    const at = left.indexOf(posting);
    if (at < 0) {
      return false;
    }
    left.splice(at, 1);
  }
  return left.length <= taxed.length;
}

const PostedEntry = z.object({ date: z.string(), lines: z.array(Fields) });

interface Range {
  readonly from: string;
  readonly to: string;
}

/** Checks that the ledger can be read for one account. */
async function checkAccount(
  { books, findings }: Session,
  range: Range,
  accountId: string,
): Promise<void> {
  const path = 'ledger_line.list.accountIds';
  const query = { ...range, accountIds: [accountId] };
  const found = await readAll(findings, path, books.ledgerLines.all(query));
  if (found.length === 0 || found.some(one => one.accountId !== accountId)) {
    findings.add(path, 'The lines are not those of the account.');
  }
}

/** Checks that a journal entry is in the ledger, with the lines it was posted with. */
async function checkEntry(session: Session, entry: Fields): Promise<void> {
  const { books, findings } = session;
  const path = 'ledger_line.list';
  const { lines, date } = PostedEntry.parse(entry);
  const range = { from: date, to: date };
  const found = await readAll(findings, path, books.ledgerLines.all(range));
  const own = found.filter(({ sourceId }) => sourceId === idOf(entry));
  if (!isPosted(lines, own.map(toFields))) {
    findings.add(path, 'A journal entry is not in it as it was posted.');
  }
  await checkAccount(session, range, textIn({ ...lines[0] }, 'accountId'));
  await checkPages(
    findings,
    `${path}.cursor`,
    async query =>
      await books.ledgerLines.list({ ...range, ...query, pageSize: 1 }),
  );
}

/** Uses the ledger, where the connection lists it. */
export async function checkLedger(session: Session): Promise<void> {
  const entry = session
    .known('journal_entry')
    .findLast(({ status }) => status === 'posted');
  if (hasLedger(session) && entry !== undefined) {
    await checkEntry(session, entry);
  }
}
