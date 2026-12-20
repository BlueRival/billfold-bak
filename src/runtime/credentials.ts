import { format } from 'node:util';
import type { Clock } from '../contract/clock';
import type { Logger } from '../contract/logger';
import type { UpdateCredentials } from '../contract/update-credentials';
import { CredentialsPayload } from '../model/credentials';
import type { Credentials } from '../model/credentials';
import { createError } from '../model/errors';
import { SavedCredentials } from '../model/options';
import type { ConnectorId } from '../model/primitives';
import { err, ok } from '../model/result';
import type { Result } from '../model/result';
import { startDeadline, unlessAborted } from './deadline';
import { pack, unpack } from './text';

const LEAST_LEFT_MS = 120_000;
const LONGEST_REFRESH_MS = 20_000;

export function packCredentials(payload: CredentialsPayload): SavedCredentials {
  return SavedCredentials.parse(pack(payload));
}

/** Reads saved credentials. Text that this connector did not make means a new sign-in. */
export function unpackCredentials(
  text: string,
  connectorId: ConnectorId,
): Result<CredentialsPayload> {
  const payload = unpack(text, CredentialsPayload);
  return payload?.connectorId === connectorId
    ? ok(payload)
    : err(createError('auth_required'));
}

export interface KeeperSettings {
  readonly connectorId: ConnectorId;
  /** Asks the vendor for new credentials. */
  readonly renew: (
    old: Credentials,
    signal: AbortSignal,
  ) => Promise<Result<Credentials>>;
  readonly updateCredentials: UpdateCredentials;
  readonly clock: Clock;
  readonly logger: Logger;
}

/** Holds the credentials of one handle, and has them refreshed when they need it. */
export interface CredentialKeeper {
  current(signal: AbortSignal): Promise<Result<CredentialsPayload>>;
  /** Gives other credentials in place of those whose access token was refused. */
  replace(
    refusedToken: string,
    signal: AbortSignal,
  ): Promise<Result<CredentialsPayload>>;
}

/** What one refresh gave, and the text to save after it. */
interface Refreshed {
  readonly text: SavedCredentials;
  readonly result: Result<CredentialsPayload>;
}

class Keeper implements CredentialKeeper {
  readonly #settings: KeeperSettings;
  #held: CredentialsPayload;
  #updating: Promise<Result<CredentialsPayload>> | undefined;

  constructor(first: CredentialsPayload, settings: KeeperSettings) {
    this.#held = first;
    this.#settings = settings;
  }

  async current(signal: AbortSignal): Promise<Result<CredentialsPayload>> {
    return await this.#get(undefined, signal);
  }

  async replace(
    refusedToken: string,
    signal: AbortSignal,
  ): Promise<Result<CredentialsPayload>> {
    return await this.#get(refusedToken, signal);
  }

  async #get(
    refused: string | undefined,
    signal: AbortSignal,
  ): Promise<Result<CredentialsPayload>> {
    if (this.#isGood(this.#held, refused)) {
      return ok(this.#held);
    }
    this.#updating ??= this.#update(refused);
    const result = await unlessAborted(this.#updating, signal);
    return result ?? err(createError('aborted'));
  }

  #isGood(
    { credentials }: CredentialsPayload,
    refused: string | undefined,
  ): boolean {
    const left =
      Date.parse(credentials.accessTokenExpiresAt) - this.#settings.clock.now();
    return left > LEAST_LEFT_MS && credentials.accessToken !== refused;
  }

  async #update(
    refused: string | undefined,
  ): Promise<Result<CredentialsPayload>> {
    try {
      const result = await this.#askHost(refused);
      if (result.ok) {
        this.#held = result.value;
      }
      return result;
    } catch (error) {
      this.#settings.logger.error('update_credentials_failed', {
        error: format('%s', error),
      });
      return err(createError('unavailable'));
    } finally {
      this.#updating = undefined;
    }
  }

  async #askHost(
    refused: string | undefined,
  ): Promise<Result<CredentialsPayload>> {
    // A host may repeat its transaction. The vendor must not be asked twice about one text,
    // because the first answer can have ended the old refresh token.
    const done = new Map<string, Promise<Refreshed>>();
    let last: Promise<Refreshed> | undefined;
    const returned = await this.#settings.updateCredentials(async saved => {
      last = done.get(saved) ?? this.#refresh(saved, refused);
      done.set(saved, last);
      return (await last).text;
    });
    if (last !== undefined) {
      return (await last).result;
    }
    const other = unpackCredentials(returned, this.#settings.connectorId);
    if (other.ok && !this.#isGood(other.value, refused)) {
      throw new Error('updateCredentials did not call refresh.');
    }
    return other;
  }

  async #refresh(
    saved: SavedCredentials,
    refused: string | undefined,
  ): Promise<Refreshed> {
    const before = unpackCredentials(saved, this.#settings.connectorId);
    if (!before.ok || this.#isGood(before.value, refused)) {
      return { text: saved, result: before };
    }
    const renewed = await this.#renew(before.value.credentials);
    if (!renewed.ok) {
      return { text: saved, result: renewed };
    }
    const after = { ...before.value, credentials: renewed.value };
    return { text: packCredentials(after), result: ok(after) };
  }

  async #renew(old: Credentials): Promise<Result<Credentials>> {
    const { clock, renew, logger } = this.#settings;
    const deadline = startDeadline(clock, LONGEST_REFRESH_MS);
    try {
      const work = renew(old, deadline.signal);
      const result = await unlessAborted(work, deadline.signal);
      return result ?? err(createError('timeout'));
    } catch (error) {
      logger.error('credentials_refresh_failed', {
        error: format('%s', error),
      });
      return err(createError('internal'));
    } finally {
      deadline.cancel();
    }
  }
}

export function createCredentialKeeper(
  first: CredentialsPayload,
  settings: KeeperSettings,
): CredentialKeeper {
  return new Keeper(first, settings);
}
