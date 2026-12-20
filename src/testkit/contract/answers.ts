// Checks 1 and 2 of the connector contract suite (.agents/connector-contract.md section 10.1):
// each recorded answer maps to a valid value, or to its expected error.

import type {
  Adapter,
  ConfiguredConnector,
  Connector,
} from '../../contract/connector';
import type { ConnectorAuth } from '../../contract/auth';
import type { JsonValue } from '../../contract/http';
import type { Answer } from '../fetch';
import type { Options } from '../../model/options';
import { ok } from '../../model/result';
import type { Issue } from '../../runtime/enforce';
import { onHandle } from './drive';
import { isSuccess } from './fixtures';
import type { Case, Fixture } from './fixtures';
import { operate } from './operate';
import type { Outcome } from './operate';

export interface Subject {
  readonly connector: Connector;
  readonly options: Options;
  readonly configured: ConfiguredConnector;
  readonly adapter: Adapter;
}

/** The text of a recorded body. A string is the raw text, so XML and empty answers can be written down. */
export const textOf = (body: JsonValue): string =>
  typeof body === 'string' ? body : JSON.stringify(body);

/** The answers of a fixture, one for each request of its operation, in order. */
export const answersOf = ({
  before = [],
  response,
}: Fixture): readonly Answer[] =>
  [...before, response].map(answer => ({
    ...answer,
    body: textOf(answer.body),
  }));

/**
 * Gives the answers of the fixtures in order, one for each request. The last answer also answers
 * every request after it, so a retry of the last request gets the same answer again.
 */
export function inTurn(fixtures: readonly Fixture[]): () => Answer {
  const answers = fixtures.flatMap(answersOf);
  let sent = 0;
  // Every fixture has a last answer, so the first request replaces this one.
  let held: Answer = { status: 500, body: '' };
  return () => {
    held = answers[sent] ?? held;
    sent += 1;
    return held;
  };
}

/** In place of the refresh of the connector, for the checks that are not about sign-in. */
export const renewAnyway: ConnectorAuth['refresh'] = async (_ctx, old) =>
  await Promise.resolve(ok({ ...old, accessToken: 'access-2' }));

/** The path of a fixture in a fault. */
export const pathOf = ({ adapterId, object, name }: Case): string =>
  `fixtures/${adapterId}/${object}/${name}.json`;

interface Described {
  readonly code: string;
  readonly retryable: boolean;
  readonly retryAfterMs?: number | undefined;
}

const describe = ({ code, retryable, retryAfterMs }: Described): string =>
  retryAfterMs === undefined
    ? `${code} (retryable ${String(retryable)})`
    : `${code} (retryable ${String(retryable)}, after ${String(retryAfterMs)} ms)`;

const same = (one: Described, other: Described): boolean =>
  one.code === other.code &&
  one.retryable === other.retryable &&
  one.retryAfterMs === other.retryAfterMs;

function judgeError(
  path: string,
  wanted: Described,
  outcome: Outcome,
): readonly Issue[] {
  if (outcome.ok) {
    return [{ path, message: 'It must give an error, and it gives a value.' }];
  }
  return same(wanted, outcome.error)
    ? []
    : [
        {
          path,
          message: `It must give ${describe(wanted)}, and it gives ${describe(outcome.error)}.`,
        },
      ];
}

function judge(one: Case, outcome: Outcome): readonly Issue[] {
  const path = pathOf(one);
  const { response, expected } = one.fixture;
  // The fixture schema gives `expected` to every answer that is not a success.
  if (!isSuccess(response.status) && expected !== undefined) {
    return judgeError(path, expected, outcome);
  }
  return outcome.ok
    ? []
    : [
        {
          path,
          message: `It must give a value, and it gives ${outcome.error.code}.`,
        },
      ];
}

const counted = (count: number, thing: string): string =>
  `${String(count)} ${thing}${count === 1 ? '' : 's'}`;

/**
 * A success whose fixture has answers before its last sends one request for each answer. A
 * fixture with one answer gives it to every request, and an error may be retried, so neither
 * is counted.
 */
function judgeCount(one: Case, sent: number): readonly Issue[] {
  const { before, response } = one.fixture;
  const answers = answersOf(one.fixture).length;
  return before === undefined || !isSuccess(response.status) || sent === answers
    ? []
    : [
        {
          path: pathOf(one),
          message: `The operation sends ${counted(sent, 'request')}, and the fixture has ${counted(answers, 'answer')}. It needs one answer for each request, in order.`,
        },
      ];
}

/** Calls the operation of one fixture, with its answers in turn. */
export async function checkAnswer(
  subject: Subject,
  one: Case,
): Promise<readonly Issue[]> {
  const next = inTurn([one.fixture]);
  let sent = 0;
  const done = await onHandle(
    {
      ...subject,
      answer: () => {
        sent += 1;
        return next();
      },
      refresh: renewAnyway,
    },
    async books => await operate(books, one.object, one.fixture),
  );
  return done.ok
    ? [...judge(one, done.value), ...judgeCount(one, sent)]
    : [{ path: pathOf(one), message: `connect gives ${done.error.code}.` }];
}
