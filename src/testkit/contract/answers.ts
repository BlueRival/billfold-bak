// Checks 1 and 2 of the connector contract suite (.agents/connector-contract.md section 10.1):
// each recorded answer maps to a valid value, or to its expected error.

import type {
  Adapter,
  ConfiguredConnector,
  Connector,
} from '../../contract/connector';
import type { ConnectorAuth } from '../../contract/auth';
import type { JsonValue } from '../../contract/http';
import type { Options } from '../../model/options';
import { ok } from '../../model/result';
import type { Issue } from '../../runtime/enforce';
import { drive } from './drive';
import { isSuccess } from './fixtures';
import type { Case } from './fixtures';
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

/** Calls the operation of one fixture, with its answer to every request. */
export async function checkAnswer(
  subject: Subject,
  one: Case,
): Promise<readonly Issue[]> {
  const { response } = one.fixture;
  const driven = await drive({
    ...subject,
    answer: () => ({ ...response, body: textOf(response.body) }),
    refresh: renewAnyway,
  });
  if (!driven.books.ok) {
    return [
      {
        path: pathOf(one),
        message: `connect gives ${driven.books.error.code}.`,
      },
    ];
  }
  const books = driven.books.value;
  return judge(one, await driven.run(operate(books, one.object, one.fixture)));
}
