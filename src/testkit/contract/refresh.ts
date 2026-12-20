// Check 5 of the connector contract suite (.agents/connector-contract.md section 10.1): a 401
// makes the handle refresh once and send the request once more.

import type { ConnectorAuth } from '../../contract/auth';
import type { Answer } from '../fetch';
import type { Issue } from '../../runtime/enforce';
import { answersOf, inTurn, pathOf, textOf } from './answers';
import type { Subject } from './answers';
import { onHandle } from './drive';
import { isSuccess } from './fixtures';
import type { AuthFixture, Case } from './fixtures';
import { operate } from './operate';

/** Answers the first request with a 401, the refresh with its fixture, and then the case. */
class Probe {
  #refreshes = 0;
  #sent = 0;
  #refreshing = false;
  readonly #auth: ConnectorAuth;
  readonly #refreshAnswer: Answer;
  readonly #caseAnswer: () => Answer;
  readonly #answers: number;

  constructor(auth: ConnectorAuth, refresh: AuthFixture, one: Case) {
    this.#auth = auth;
    this.#refreshAnswer = {
      ...refresh.response,
      body: textOf(refresh.response.body),
    };
    this.#caseAnswer = inTurn([one.fixture]);
    this.#answers = answersOf(one.fixture).length;
  }

  readonly refresh: ConnectorAuth['refresh'] = async (ctx, old) => {
    this.#refreshes += 1;
    this.#refreshing = true;
    const renewed = await this.#auth.refresh(ctx, old);
    this.#refreshing = false;
    return renewed;
  };

  readonly answer = (): Answer => {
    if (this.#refreshing) {
      return this.#refreshAnswer;
    }
    this.#sent += 1;
    return this.#sent === 1 ? { status: 401, body: '' } : this.#caseAnswer();
  };

  /** The fault, when it did not refresh once and send the first request one more time. */
  faults(path: string): readonly Issue[] {
    return this.#refreshes === 1 && this.#sent === this.#answers + 1
      ? []
      : [
          {
            path,
            message: `After a 401 it must refresh once and send the request one more time. It refreshes ${String(this.#refreshes)} times and sends the request ${String(this.#sent)} times in all.`,
          },
        ];
  }
}

/** Refreshes after a 401 on the first case of the adapter that has a success answer. */
export async function checkRefresh(
  subject: Subject,
  cases: readonly Case[],
  refresh: AuthFixture,
): Promise<readonly Issue[]> {
  const firsts = cases
    .filter(
      ({ adapterId, fixture }) =>
        adapterId === subject.adapter.id && isSuccess(fixture.response.status),
    )
    .slice(0, 1);
  const faults = await Promise.all(
    firsts.map(async one => {
      const probe = new Probe(subject.configured.auth, refresh, one);
      await onHandle(
        { ...subject, refresh: probe.refresh, answer: probe.answer },
        async books => await operate(books, one.object, one.fixture),
      );
      return probe.faults(pathOf(one));
    }),
  );
  return faults.flat();
}
