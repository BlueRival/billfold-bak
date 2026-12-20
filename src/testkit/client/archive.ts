// Takes what a run made out of use at its end, so that many runs do not fill the company.

import type { RecordType } from '../../model/objects';
import type { Result } from '../../model/result';
import type { Fields } from './record';
import { can, idOf, subjectOf, versionOf } from './session';
import type { Session, Subject } from './session';

const ARCHIVED = { status: 'archived' } as const;

const canArchive = (subject: Subject): boolean =>
  can(subject, 'update') &&
  subject.table.fields['status']?.update === 'optional';

/** The record as it is now. Later writes of the run may have changed its version. */
async function currentOf(subject: Subject, record: Fields) {
  const { session, type, part, table } = subject;
  if (!table.optimisticConcurrency) {
    return record;
  }
  return session.findings.expectOk(
    `${type}.archive`,
    await part.get(idOf(record)),
  );
}

/** A system may keep a record in use, such as a contact with an open balance, out of the archive. */
const isInUse = (answer: Result<Fields>): boolean =>
  !answer.ok && answer.error.reason === 'record_in_use';

async function archive(subject: Subject, record: Fields): Promise<void> {
  const { session, type, part } = subject;
  const { findings } = session;
  const current = await currentOf(subject, record);
  if (current === undefined) {
    return;
  }
  const options = versionOf(subject, current);
  const answer = await part.update(idOf(current), ARCHIVED, options);
  if (isInUse(answer)) {
    return;
  }
  const archived = findings.expectOk(`${type}.archive`, answer);
  if (archived !== undefined && archived['status'] !== 'archived') {
    findings.add(`${type}.archive.status`, 'The status must be archived.');
  }
}

/**
 * Archives each record that the run made, where its type can be archived. Types go in the
 * reverse of the order given, and records newest first, so a record goes before what it needs,
 * such as a sub-account before its parent.
 */
export async function archiveMade(
  session: Session,
  types: readonly RecordType[],
): Promise<void> {
  for (const subject of types
    .toReversed()
    .map(type => subjectOf(session, type))) {
    if (canArchive(subject)) {
      for (const record of session.made(subject.type).toReversed()) {
        await archive(subject, record);
      }
    }
  }
}
