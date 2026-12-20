// Check 9 of the connector contract suite (.agents/connector-contract.md section 10.1): a call
// waits exactly the delay that the answer asks for, on the fake clock, before it tries again.

import type { Issue } from '../../runtime/enforce';
import { LONGEST_FROM_VENDOR_MS } from '../../runtime/retry';
import { pathOf, renewAnyway, textOf } from './answers';
import type { Subject } from './answers';
import { drive } from './drive';
import type { Case } from './fixtures';
import { operate } from './operate';

const READS: ReadonlySet<string> = new Set(['list', 'get', 'list_deleted']);

/** Whether a call of the case only reads, so it may always be sent again. */
const isRead = ({ object, fixture }: Case): boolean =>
  object === 'company' ||
  object === 'ledger_line' ||
  READS.has(fixture.operation);

function judge(
  one: Case,
  delay: number,
  gaps: readonly number[],
): readonly Issue[] {
  const path = pathOf(one);
  if (gaps.some(gap => gap !== delay)) {
    return [
      {
        path,
        message: `It must wait ${String(delay)} ms before it sends the request again, and it waits ${gaps.join(', ')} ms.`,
      },
    ];
  }
  return gaps.length === 0 && isRead(one) && delay <= LONGEST_FROM_VENDOR_MS
    ? [
        {
          path,
          message:
            'A read must be sent again after the delay, and it is sent once.',
        },
      ]
    : [];
}

/** Answers every request with the recorded delay, and gives the time between the requests. */
async function gapsOf(subject: Subject, one: Case): Promise<readonly number[]> {
  const { response } = one.fixture;
  const gaps: number[] = [];
  let last: number | undefined = undefined;
  const driven = await drive({
    ...subject,
    answer: (_request, now) => {
      if (last !== undefined) {
        gaps.push(now - last);
      }
      last = now;
      return { ...response, body: textOf(response.body) };
    },
    refresh: renewAnyway,
  });
  if (driven.books.ok) {
    await driven.run(operate(driven.books.value, one.object, one.fixture));
  }
  return gaps;
}

/** Times the requests of each case whose expected error carries a delay. */
export async function checkDelay(
  subject: Subject,
  one: Case,
): Promise<readonly Issue[]> {
  const delay = one.fixture.expected?.retryAfterMs;
  return delay === undefined
    ? []
    : judge(one, delay, await gapsOf(subject, one));
}
