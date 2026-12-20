// Check 4 of the connector contract suite (.agents/connector-contract.md section 10.1): a write
// sends the request body that its fixture recorded.

import { isDeepStrictEqual } from 'node:util';
import type { JsonValue } from '../../contract/http';
import type { Operation } from '../../model/operations';
import type { Issue } from '../../runtime/enforce';
import { pathOf, renewAnyway, textOf } from './answers';
import type { Subject } from './answers';
import { onHandle } from './drive';
import { isSuccess, parseJson } from './fixtures';
import type { Case } from './fixtures';
import { operate } from './operate';

const WRITES: ReadonlySet<Operation> = new Set([
  'create',
  'update',
  'void',
  'delete',
]);

/** Whether a sent body is the recorded one: the same text for a string, else the same JSON. */
function sameBody(recorded: JsonValue, body: string): boolean {
  if (typeof recorded === 'string') {
    return body === recorded;
  }
  const sent = parseJson(body);
  return sent.ok && isDeepStrictEqual(sent.value, recorded);
}

/** The body of each request that a call with the case's answer sends. */
async function bodiesOf(
  subject: Subject,
  one: Case,
): Promise<readonly string[]> {
  const bodies: string[] = [];
  const { response } = one.fixture;
  await onHandle(
    {
      ...subject,
      answer: request => {
        bodies.push(request.body);
        return { ...response, body: textOf(response.body) };
      },
      refresh: renewAnyway,
    },
    async books => await operate(books, one.object, one.fixture),
  );
  return bodies;
}

/** Calls a write with its answer, and looks for the recorded body among the requests. */
export async function checkRequest(
  subject: Subject,
  one: Case,
): Promise<readonly Issue[]> {
  const { operation, response, request } = one.fixture;
  if (!WRITES.has(operation) || !isSuccess(response.status)) {
    return [];
  }
  const path = pathOf(one);
  if (request === undefined) {
    return [
      {
        path,
        message:
          'Check 4 needs `request` in a write fixture with a success answer.',
      },
    ];
  }
  const bodies = await bodiesOf(subject, one);
  return bodies.some(body => sameBody(request, body))
    ? []
    : [
        {
          path,
          message: `No request it sends has the body in \`request\`. It sends: ${bodies.map(body => (body === '' ? 'no body' : body)).join('; ')}.`,
        },
      ];
}
