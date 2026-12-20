// Checks 1 and 2 of the connector contract suite (.agents/connector-contract.md section 10.1):
// each recorded answer maps to a valid value, or to its expected error.

import type {
  Adapter,
  ConfiguredConnector,
  Connector,
} from '../../contract/connector';
import type { Options } from '../../model/options';
import { ok } from '../../model/result';
import type { Issue } from '../../runtime/enforce';
import { drive } from './drive';
import type { Case } from './fixtures';
import { operate } from './operate';
import type { Outcome } from './operate';

export interface Subject {
  readonly connector: Connector;
  readonly options: Options;
  readonly configured: ConfiguredConnector;
  readonly adapter: Adapter;
}

/** The path of a fixture in a fault. */
export const pathOf = ({ adapterId, object, name }: Case): string =>
  `fixtures/${adapterId}/${object}/${name}.json`;

const isSuccess = (status: number): boolean => status >= 200 && status < 300;

function judgeError(
  path: string,
  one: Case,
  outcome: Outcome,
): readonly Issue[] {
  if (outcome.ok) {
    return [{ path, message: 'It must give an error, and it gives a value.' }];
  }
  const { code, retryable } = outcome.error;
  const { expected } = one.fixture;
  return expected?.code === code && expected.retryable === retryable
    ? []
    : [
        {
          path,
          message: `It must give ${String(expected?.code)} (retryable ${String(expected?.retryable)}), and it gives ${code} (retryable ${String(retryable)}).`,
        },
      ];
}

function judge(one: Case, outcome: Outcome): readonly Issue[] {
  const path = pathOf(one);
  if (!isSuccess(one.fixture.response.status)) {
    return judgeError(path, one, outcome);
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
  const { status, headers, body } = one.fixture.response;
  // A string is the raw text of the answer, so XML and empty answers can be written down.
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const driven = await drive({
    ...subject,
    answer: () => ({ status, headers, body: text }),
    refresh: async (_ctx, old) =>
      await Promise.resolve(ok({ ...old, accessToken: 'access-2' })),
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
