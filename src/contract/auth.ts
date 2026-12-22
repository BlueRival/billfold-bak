import type { Credentials, Tenant } from '../model/credentials';
import type { Access } from '../model/options';
import type { Result } from '../model/result';
import type { AuthContext } from './context';
import type { Classifier } from './http';

export interface SignInUrlInput {
  readonly redirectUri: string;
  /** Made and checked by the host. The connector passes it on. */
  readonly state: string;
  readonly access: Access;
  /** Present when the manifest says `pkce`. The method is S256. */
  readonly pkceChallenge?: string;
}

export interface ExchangeInput {
  readonly redirectUri: string;
  /** The query of the address that the user came back to. */
  readonly callbackParams: Readonly<Record<string, string>>;
  readonly pkceVerifier?: string;
}

/** What a sign-in gave. */
export interface Grant {
  readonly credentials: Credentials;
  readonly tenants: readonly Tenant[];
}

/** How a connector signs a user in. */
export interface ConnectorAuth {
  /** Reads the responses of the vendor's sign-in service, unless a request brings its own. */
  readonly classify: Classifier;
  /** The address of the vendor's sign-in page. It sends nothing. */
  signInUrl(input: SignInUrlInput): string;
  /** Turns the code of the callback into credentials, and finds the companies they reach. */
  exchange(ctx: AuthContext, input: ExchangeInput): Promise<Result<Grant>>;
  /** `auth_required` says that only a new sign-in helps. */
  refresh(
    ctx: AuthContext,
    credentials: Credentials,
  ): Promise<Result<Credentials>>;
  /** Ends the sign-in at the vendor. Absent when the vendor has no way to do that. */
  revoke?(ctx: AuthContext, credentials: Credentials): Promise<Result<void>>;
}
