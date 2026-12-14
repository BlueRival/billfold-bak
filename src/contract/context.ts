import type { Credentials, Tenant } from '../model/credentials';
import type { Access } from '../model/options';
import type { Clock } from './clock';
import type { HttpClient } from './http';
import type { Logger } from './logger';

/** What a connector has for the requests of a sign-in. Its `http` sends no bearer token. */
export interface AuthContext {
  readonly http: HttpClient;
  readonly clock: Clock;
  readonly logger: Logger;
}

/** What a connector has for one call. */
export interface CallContext extends AuthContext {
  /** The company of the connection. */
  readonly tenant: Tenant;
  readonly access: Access;
  /** Refreshed already when they needed it. */
  readonly credentials: Credentials;
  readonly signal: AbortSignal;
}
