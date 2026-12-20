// Check 4 of the connector contract suite (.agents/connector-contract.md section 10.1): a write
// sends the request body that its fixture recorded.

import { isDeepStrictEqual } from 'node:util';
import type { JsonValue } from '../../contract/http';
import type { Operation } from '../../model/operations';
import type { Issue } from '../../runtime/enforce';
import { inTurn, pathOf, renewAnyway } from './answers';
import type { Subject } from './answers';
import { onHandle } from './drive';
import { isSuccess, parseJson } from './fixtures';
import type { Case, Fixture, FixtureObject } from './fixtures';
import type { SentRequest } from '../fetch';
import { operate } from './operate';
import type { Outcome } from './operate';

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

/** What a call with a fixture's answer gives, and each request it sends: method, address and body. */
export interface Sent {
  readonly outcome: Outcome;
  readonly requests: readonly SentRequest[];
}

/** Calls the operation of a fixture on its object, with its answer to every request. */
export async function send(
  subject: Subject,
  object: FixtureObject,
  fixture: Fixture,
): Promise<Sent> {
  const requests: SentRequest[] = [];
  const next = inTurn([fixture]);
  const done = await onHandle(
    {
      ...subject,
      answer: request => {
        requests.push(request);
        return next();
      },
      refresh: renewAnyway,
    },
    async books => await operate(books, object, fixture),
  );
  return { outcome: done.ok ? done.value : done, requests };
}

/** Calls a write with its answer, and looks for the recorded body among the requests. */
async function checkRequest(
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
  const { requests } = await send(subject, one.object, one.fixture);
  const bodies = requests.map(({ body }) => body);
  return bodies.some(body => sameBody(request, body))
    ? []
    : [
        {
          path,
          message: `No request it sends has the body in \`request\`. It sends: ${bodies.map(body => (body === '' ? 'no body' : body)).join('; ')}.`,
        },
      ];
}

/** Check 4, on each case of one adapter. */
export async function checkRequests(
  subject: Subject,
  cases: readonly Case[],
): Promise<readonly Issue[]> {
  const found = await Promise.all(
    cases
      .filter(({ adapterId }) => adapterId === subject.adapter.id)
      .map(async one => await checkRequest(subject, one)),
  );
  return found.flat();
}
