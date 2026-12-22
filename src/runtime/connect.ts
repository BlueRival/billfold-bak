import { z } from 'zod';
import type { ConnectorAuth } from '../contract/auth';
import type { Connector } from '../contract/connector';
import type { Limiter } from '../contract/limiter';
import type { UpdateCredentials } from '../contract/update-credentials';
import { Credentials } from '../model/credentials';
import type { CredentialsPayload, Tenant } from '../model/credentials';
import { createError } from '../model/errors';
import { LimitRule } from '../model/options';
import type { Options, SavedCredentials } from '../model/options';
import type { ConnectorId } from '../model/primitives';
import { err, ok } from '../model/result';
import type { Result } from '../model/result';
import { BillfoldUsageError } from '../model/usage-error';
import { createAuthContext } from './auth-context';
import { openCaller } from './call';
import { createConnection } from './connection';
import type { Connection } from './connection';
import { createCredentialKeeper, unpackCredentials } from './credentials';
import type { CredentialKeeper } from './credentials';
import { guard } from './guard';
import { createMemoryLimiter } from './limiter';
import { nameApp } from './limits';
import { resolveServices } from './services';
import type { ServiceOptions, Services } from './services';
import { configure } from './setup';
import { validateAnswer } from './validate';

export interface ConnectArguments extends ServiceOptions {
  readonly connector: Connector;
  /** What this connector needs, by the `key` of each of its `configFields`. */
  readonly options: Options;
  /** What `finishSignIn` gave, or what `updateCredentials` saved after that. */
  readonly credentials: SavedCredentials;
  /** The id of one of the companies that `finishSignIn` gave. */
  readonly companyId: string;
  /** Saves new credentials, under a lock. */
  readonly updateCredentials: UpdateCredentials;
  /** In place of the limits that the connector knows, for example for a larger plan. */
  readonly limits?: readonly LimitRule[];
  /** Pass the same one to each handle that shares an account or an app. */
  readonly limiter?: Limiter;
  /** How long a request may take, in milliseconds, when its connector sets no time for it. 30 s by default. */
  readonly timeoutMs?: number;
}

const CheckedHere = z.object({
  updateCredentials: z.instanceof(Function),
  limits: z.array(LimitRule).exactOptional(),
  timeoutMs: z.int().positive().exactOptional(),
});

function checkUse(args: ConnectArguments): void {
  const [issue] = CheckedHere.safeParse(args).error?.issues ?? [];
  if (issue !== undefined) {
    throw new BillfoldUsageError(
      `"${issue.path.join('.')}" of connect is wrong: ${issue.message}`,
    );
  }
}

function createKeeper(
  first: CredentialsPayload,
  { updateCredentials }: ConnectArguments,
  {
    auth,
    services,
  }: { readonly auth: ConnectorAuth; readonly services: Services },
): CredentialKeeper {
  const { clock, logger } = services;
  return createCredentialKeeper(first, {
    connectorId: first.connectorId,
    renew: async (old, signal) => {
      const answer = await auth.refresh(
        createAuthContext(services, { signal, classify: auth.classify }),
        old,
      );
      const told = { logger, operation: 'credentials.refresh' };
      return answer.ok
        ? validateAnswer(Credentials, answer.value, told)
        : answer;
    },
    updateCredentials,
    clock,
    logger,
  });
}

interface SignedIn {
  readonly payload: CredentialsPayload;
  readonly tenant: Tenant;
}

/** Reads the credentials, and finds the company in what they reach. */
function findCompany(
  { credentials, companyId }: ConnectArguments,
  connectorId: ConnectorId,
): Result<SignedIn> {
  const payload = unpackCredentials(credentials, connectorId);
  if (!payload.ok) {
    return payload;
  }
  const { tenants } = payload.value;
  const tenant = tenants.find(one => one.tenantId === companyId);
  return tenant === undefined
    ? err(createError('not_found'))
    : ok({ payload: payload.value, tenant });
}

async function open(
  args: ConnectArguments,
  services: Services,
): Promise<Result<Connection>> {
  const { connector, options, companyId, limits, timeoutMs } = args;
  const configured = configure(connector, options);
  if (!configured.ok) {
    return configured;
  }
  const { id } = connector.manifest;
  const found = findCompany(args, id);
  if (!found.ok) {
    return found;
  }
  const { payload, tenant } = found.value;
  const { auth } = configured.value;
  const app = nameApp(options);
  const caller = await openCaller({
    connectorId: id,
    configured: configured.value,
    keeper: createKeeper(payload, args, { auth, services }),
    tenant,
    owner: { connectorId: id, tenant: companyId, grant: payload.grantId, app },
    ...(limits === undefined ? {} : { rules: limits }),
    timeoutMs,
    limiter: args.limiter ?? createMemoryLimiter(services.clock),
    services,
  });
  return caller.ok ? ok(createConnection(caller.value)) : caller;
}

/** Opens a handle to the books of one company. Keep the handle, and use it again. */
export async function connect(
  args: ConnectArguments,
): Promise<Result<Connection>> {
  checkUse(args);
  const services = resolveServices(args);
  return await guard(services.logger, async () => await open(args, services));
}
