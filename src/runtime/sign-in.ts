import { z } from 'zod';
import type { ConnectorAuth, Grant } from '../contract/auth';
import type { Connector } from '../contract/connector';
import { Credentials, SessionPayload, Tenant } from '../model/credentials';
import { createError } from '../model/errors';
import { Access, SignInSession, StartedSignIn } from '../model/options';
import type {
  Company,
  FinishedSignIn,
  Options,
  SavedCredentials,
} from '../model/options';
import { Instant } from '../model/primitives';
import type { ConnectorId } from '../model/primitives';
import { err, ok } from '../model/result';
import type { Result } from '../model/result';
import { createAuthContext } from './auth-context';
import { packCredentials, unpackCredentials } from './credentials';
import { guard } from './guard';
import { createGrantId, createVerifier, sha256 } from './secrets';
import { resolveServices } from './services';
import type { ServiceOptions, Services } from './services';
import { configure } from './setup';
import { pack, unpack } from './text';
import { validate, validateAnswer } from './validate';

const SESSION_MS = 3_600_000;

interface SignInArguments extends ServiceOptions {
  readonly connector: Connector;
  readonly options: Options;
}

const StartInput = z.object({
  access: Access,
  redirectUri: z.url(),
  state: z.string(),
});

export interface StartSignInArguments
  extends SignInArguments, Readonly<z.infer<typeof StartInput>> {}

export interface FinishSignInArguments extends SignInArguments {
  /** What `startSignIn` gave. */
  readonly session: SignInSession;
  /** The query of the address that the user came back to. */
  readonly callbackParams: Readonly<Record<string, string>>;
}

export interface RevokeSignInArguments extends SignInArguments {
  readonly credentials: SavedCredentials;
}

const FinishInput = z.object({
  callbackParams: z.record(z.string(), z.string()),
});

const GrantSchema = z.strictObject({
  credentials: Credentials,
  tenants: z.array(Tenant).readonly(),
});

type Work<T> = (
  auth: ConnectorAuth,
  services: Services,
) => Result<T> | Promise<Result<T>>;

/** Gets the connector ready and does the work with it. */
async function withConnector<T>(
  args: SignInArguments,
  work: Work<T>,
): Promise<Result<T>> {
  const services = resolveServices(args);
  return await guard(services.logger, async () => {
    const configured = configure(args.connector, args.options);
    return configured.ok
      ? await work(configured.value.auth, services)
      : configured;
  });
}

/** Gives the address to send the user to, and the session to keep until the user is back. */
export async function startSignIn(
  args: StartSignInArguments,
): Promise<Result<StartedSignIn>> {
  return await withConnector(args, (auth, { clock }) => {
    const input = validate(StartInput, args);
    if (!input.ok) {
      return input;
    }
    const { id, pkce } = args.connector.manifest;
    const { access, redirectUri } = input.value;
    const pkceVerifier = createVerifier();
    const expiresAt = new Date(clock.now() + SESSION_MS).toISOString();
    const session: SessionPayload = {
      layout: 1,
      connectorId: id,
      access,
      redirectUri,
      expiresAt: Instant.parse(expiresAt),
      ...(pkce ? { pkceVerifier } : {}),
    };
    const url = auth.signInUrl({
      ...input.value,
      ...(pkce ? { pkceChallenge: sha256(pkceVerifier) } : {}),
    });
    return ok(StartedSignIn.parse({ url, session: pack(session) }));
  });
}

function readSession(
  text: string,
  connectorId: ConnectorId,
  now: number,
): Result<SessionPayload> {
  const session = unpack(text, SessionPayload);
  if (
    session?.connectorId === connectorId &&
    Date.parse(session.expiresAt) > now
  ) {
    return ok(session);
  }
  const message =
    'The session is over, or another connector made it. Start the sign-in again.';
  return err(
    createError('validation_failed', {
      issues: [{ path: 'session', message }],
    }),
  );
}

function toCompany({ tenantId, name }: Tenant): Company {
  return { companyId: tenantId, ...(name === undefined ? {} : { name }) };
}

function toFinished(
  { credentials, tenants }: Grant,
  { connectorId, access }: SessionPayload,
): Result<FinishedSignIn> {
  if (tenants.length === 0) {
    return err(createError('not_found'));
  }
  const saved = packCredentials({
    layout: 1,
    connectorId,
    grantId: createGrantId(),
    access,
    credentials,
    tenants,
  });
  return ok({
    credentials: saved,
    companies: tenants.map(one => toCompany(one)),
  });
}

/** The context of one sign-in request, which nothing can abort. */
function contextOf(services: Services, { classify }: ConnectorAuth) {
  return createAuthContext(services, {
    signal: new AbortController().signal,
    classify,
  });
}

/** Turns what the user came back with into credentials to save. */
export async function finishSignIn(
  args: FinishSignInArguments,
): Promise<Result<FinishedSignIn>> {
  return await withConnector(args, async (auth, services) => {
    const input = validate(FinishInput, args);
    if (!input.ok) {
      return input;
    }
    const { id } = args.connector.manifest;
    const session = readSession(args.session, id, services.clock.now());
    if (!session.ok) {
      return session;
    }
    const { redirectUri, pkceVerifier } = session.value;
    const ctx = contextOf(services, auth);
    const grant = await auth.exchange(ctx, {
      ...input.value,
      redirectUri,
      ...(pkceVerifier === undefined ? {} : { pkceVerifier }),
    });
    if (!grant.ok) {
      return grant;
    }
    const checked = validateAnswer(GrantSchema, grant.value, {
      logger: services.logger,
      operation: 'sign_in',
    });
    return checked.ok ? toFinished(checked.value, session.value) : checked;
  });
}

/** Ends the sign-in at the vendor. `unsupported` when the vendor has no way to do that. */
export async function revokeSignIn(
  args: RevokeSignInArguments,
): Promise<Result<void>> {
  return await withConnector(args, async (auth, services) => {
    const payload = unpackCredentials(
      args.credentials,
      args.connector.manifest.id,
    );
    if (!payload.ok) {
      return payload;
    }
    const ctx = contextOf(services, auth);
    return auth.revoke === undefined
      ? err(createError('unsupported'))
      : await auth.revoke(ctx, payload.value.credentials);
  });
}
