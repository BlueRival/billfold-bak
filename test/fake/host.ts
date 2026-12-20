import type { Clock } from '../../src/contract/clock';
import type { Connector } from '../../src/contract/connector';
import type { Options, SavedCredentials } from '../../src/model/options';
import type { Result } from '../../src/model/result';
import { connect } from '../../src/runtime/connect';
import type { Connection } from '../../src/runtime/connection';
import { finishSignIn, startSignIn } from '../../src/runtime/sign-in';
import type { MockLogger } from '../../src/testkit/logger';

/** What differs between two accounting systems, and the world that both run in. */
export interface Target {
  readonly connector: Connector;
  readonly options: Options;
  readonly fetch: typeof globalThis.fetch;
  readonly clock: Clock;
  readonly logger: MockLogger;
}

const redirectUri = 'https://host.test/callback';

export function unwrap<T>(answer: Result<T>): T {
  if (!answer.ok) {
    throw new Error(JSON.stringify(answer.error));
  }
  return answer.value;
}

/** A host that keeps the saved credentials in memory, with a lock on them. */
export class FakeHost {
  readonly #target: Target;
  readonly #access: 'read' | 'read_write';
  #saved: Promise<SavedCredentials> | undefined;
  #companyId = '';

  constructor(target: Target, access: 'read' | 'read_write' = 'read_write') {
    this.#target = target;
    this.#access = access;
  }

  /** Signs in, as a user who accepts what the sign-in page asks. */
  async signIn(): Promise<void> {
    const started = unwrap(
      await startSignIn({
        ...this.#target,
        access: this.#access,
        redirectUri,
        state: 'state-1',
      }),
    );
    const state = new URL(started.url).searchParams.get('state') ?? '';
    const { credentials, companies } = unwrap(
      await finishSignIn({
        ...this.#target,
        session: started.session,
        callbackParams: { code: 'code-1', state },
      }),
    );
    this.#saved = Promise.resolve(credentials);
    this.#companyId = companies[0]?.companyId ?? '';
  }

  /** Opens a handle with the credentials as they are saved now. */
  async open(): Promise<Connection> {
    if (this.#saved === undefined) {
      await this.signIn();
    }
    const credentials = await this.#read();
    return unwrap(
      await connect({
        ...this.#target,
        credentials,
        companyId: this.#companyId,
        updateCredentials: async change => {
          this.#saved = this.#read().then(change);
          return await this.#saved;
        },
      }),
    );
  }

  async #read(): Promise<SavedCredentials> {
    if (this.#saved === undefined) {
      throw new Error('Nobody has signed in.');
    }
    return await this.#saved;
  }
}
