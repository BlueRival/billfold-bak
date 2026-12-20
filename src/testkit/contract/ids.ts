// Check 8 of the connector contract suite (.agents/connector-contract.md section 10.1): adapters
// given fixtures of the same record give the same id for it.

import { z } from 'zod';
import type { Issue } from '../../runtime/enforce';
import { pathOf } from './answers';
import type { Subject } from './answers';
import type { Case } from './fixtures';
import { casesOf, GIVES, recordsOf } from './reads';
import { send } from './request';

/** Every record of the unified model has an id. */
const Identified = z.object({ id: z.string() });

interface Given {
  readonly one: Case;
  /** The ids of the records it gives, in order. */
  readonly ids: string;
}

async function givenOf(subject: Subject, one: Case): Promise<Given> {
  const { outcome } = await send(subject, one.object, one.fixture);
  const records =
    outcome.ok && outcome.value !== undefined
      ? recordsOf(one.fixture.operation, outcome.value)
      : [];
  return {
    one,
    ids: records.map(record => Identified.parse(record).id).join(', '),
  };
}

/** Check 8, over the adapters: each fixture path gives the same ids in every adapter folder. */
export async function checkIds(
  subjects: readonly Subject[],
  cases: readonly Case[],
): Promise<readonly Issue[]> {
  const given = await Promise.all(
    subjects.flatMap(subject =>
      casesOf(subject, cases, GIVES).map(
        async ({ one }) => await givenOf(subject, one),
      ),
    ),
  );
  const firsts = new Map<string, Given>();
  const issues: Issue[] = [];
  for (const next of given) {
    const key = `${next.one.object}/${next.one.name}`;
    const first = firsts.get(key) ?? next;
    firsts.set(key, first);
    if (first.ids !== next.ids) {
      issues.push({
        path: pathOf(next.one),
        message: `It gives these ids: ${next.ids}. The same fixture of adapter ${first.one.adapterId} gives these: ${first.ids}.`,
      });
    }
  }
  return issues;
}
