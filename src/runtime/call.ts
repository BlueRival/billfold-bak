import { z } from 'zod';
import type {
  Adapter,
  ConfiguredConnector,
  Inspection,
} from '../contract/connector';
import type { CallContext } from '../contract/context';
import type { Limiter } from '../contract/limiter';
import { AdapterId } from '../model/credentials';
import type { CredentialsPayload, Tenant } from '../model/credentials';
import { createError } from '../model/errors';
import { Capabilities } from '../model/operations';
import type { Access, LimitRule } from '../model/options';
import type { ConnectorId } from '../model/primitives';
import { err, ok } from '../model/result';
import type { Result } from '../model/result';
import { allowedOf } from './capabilities';
import type { CredentialKeeper } from './credentials';
import { unwrapCursor, wrapCursor } from './cursor';
import { guard } from './guard';
import { createHttpClient } from './http';
import { keyLimits } from './limits';
import type { LimitOwner } from './limits';
import type { Services } from './services';
import { validateAnswer } from './validate';

const WARN_BEFORE_MS = 90 * 86_400_000;

export interface CallerSettings {
  readonly connectorId: ConnectorId;
  readonly configured: Pick<ConfiguredConnector, 'adapters' | 'inspect'>;
  readonly keeper: CredentialKeeper;
  readonly tenant: Tenant;
  readonly owner: LimitOwner;
  /** In place of the limits of the adapter. */
  readonly rules?: readonly LimitRule[];
  readonly limiter: Limiter;
  readonly services: Services;
  /** How long a request may take, when its connector sets no time for it. */
  readonly timeoutMs?: number | undefined;
}

/** What the work of a call has to do it with. */
export interface Place {
  readonly ctx: CallContext;
  readonly adapter: Adapter;
  /** The cursor as the connector made it. */
  readonly cursor?: string;
  /** Makes the cursor that a host gets from the cursor of the connector. */
  readonly wrap: (cursor: string) => string;
}

export interface Plan<T> {
  /** The cursor that the host gave. */
  readonly cursor?: string;
  work(place: Place): Promise<Result<T>>;
}

/** What a host may give every call of a handle. */
export interface CallOptions {
  /** Stops the call. It then returns `aborted`. */
  readonly signal?: AbortSignal | undefined;
}

export interface Call<T> {
  /** For example `invoice.list`. */
  readonly operation: string;
  /** Checks the call before anything is sent. */
  plan(can: Capabilities): Result<Plan<T>>;
  /** The signal of the host. */
  readonly signal?: AbortSignal | undefined;
}

/** Makes the calls of one handle. */
export interface Caller {
  readonly capabilities: Capabilities;
  readonly services: Services;
  run<T>(call: Call<T>): Promise<Result<T>>;
}

/** The adapter that serves the company, and what the company can do with it. */
interface Serving {
  readonly adapter: Adapter;
  readonly can: Capabilities;
}

interface Attempt<T> {
  readonly result: Result<T>;
  readonly adapter?: Adapter;
  readonly hasCursor: boolean;
  /** One for each time the version was gone: whether the call can be repeated. */
  readonly gone: readonly boolean[];
}

const InspectionSchema: z.ZodType<Inspection> = z.strictObject({
  adapterId: AdapterId,
  capabilities: Capabilities,
});

const ignore = (): void => undefined;

function toToken(payload: Result<CredentialsPayload>): Result<string> {
  return payload.ok ? ok(payload.value.credentials.accessToken) : payload;
}

interface Opening {
  readonly adapter: Adapter;
  /** The signal of the host, if it gave one. */
  readonly signal?: AbortSignal | undefined;
  readonly onVersionGone: (canRepeat: boolean) => void;
}

/** A call's context, and the access of the sign-in, which core keeps to itself. */
interface Opened {
  readonly ctx: CallContext;
  readonly access: Access;
}

async function openContext(
  settings: CallerSettings,
  { adapter, signal = new AbortController().signal, onVersionGone }: Opening,
): Promise<Result<Opened>> {
  const { keeper, tenant, owner, limiter, services, timeoutMs } = settings;
  const payload = await keeper.current(signal);
  if (!payload.ok) {
    return payload;
  }
  const { access, credentials } = payload.value;
  const http = createHttpClient({
    ...services,
    signal,
    timeoutMs,
    limiter,
    limits: keyLimits(settings.rules ?? adapter.limits, owner),
    tokens: {
      current: async () => toToken(await keeper.current(signal)),
      replace: async refused => toToken(await keeper.replace(refused, signal)),
    },
    onVersionGone,
    classify: adapter.classify,
  });
  const { clock, logger } = services;
  const ctx = { http, clock, logger, tenant, credentials, signal };
  return ok({ ctx, access });
}

/** Tells the operator in time that a version of the vendor's API ends. */
function warnOfEnd(
  { id, retiresOn }: Adapter,
  { connectorId, services: { clock, logger } }: CallerSettings,
): void {
  if (
    retiresOn !== undefined &&
    Date.parse(retiresOn) - clock.now() < WARN_BEFORE_MS
  ) {
    const fields = { connector: connectorId, adapter: id, retiresOn };
    logger.warn('adapter_retiring', fields);
  }
}

/** The adapter that an inspection named, and what it may do there. */
function findServing(
  { configured, services }: CallerSettings,
  { adapterId, capabilities }: Inspection,
  access: Access,
): Result<Serving> {
  const adapter = configured.adapters.find(one => one.id === adapterId);
  if (adapter === undefined) {
    services.logger.error('adapter_unknown', { adapter: adapterId });
    return err(createError('internal'));
  }
  return ok({ adapter, can: allowedOf(capabilities, { adapter, access }) });
}

/** Asks the connector which of its adapters serves the company. */
async function inspect(settings: CallerSettings): Promise<Result<Serving>> {
  const { configured, services } = settings;
  const { logger } = services;
  return await guard(logger, async () => {
    const [adapter] = configured.adapters;
    const opened = await openContext(settings, {
      adapter,
      onVersionGone: ignore,
    });
    if (!opened.ok) {
      return opened;
    }
    const { ctx, access } = opened.value;
    const answer = await configured.inspect(ctx);
    const found = answer.ok
      ? validateAnswer(InspectionSchema, answer.value, {
          logger,
          operation: 'company.inspect',
        })
      : answer;
    if (!found.ok) {
      return found;
    }
    return findServing(settings, found.value, access);
  });
}

class HandleCaller implements Caller {
  readonly #settings: CallerSettings;
  #serving: Serving;

  constructor(settings: CallerSettings, serving: Serving) {
    this.#settings = settings;
    this.#serving = serving;
    warnOfEnd(serving.adapter, settings);
  }

  get capabilities(): Capabilities {
    return this.#serving.can;
  }

  get services(): Services {
    return this.#settings.services;
  }

  async run<T>(call: Call<T>): Promise<Result<T>> {
    const { operation } = call;
    if (call.signal?.aborted === true) {
      return err(createError('aborted', { operation }));
    }
    const first = await this.#attempt(call);
    const result =
      first.result.ok || first.gone.length === 0
        ? first.result
        : await this.#goOn(call, first);
    return result.ok ? result : err({ ...result.error, operation });
  }

  async #attempt<T>(call: Call<T>): Promise<Attempt<T>> {
    const gone: boolean[] = [];
    const plan = call.plan(this.#serving.can);
    if (!plan.ok) {
      return { result: plan, hasCursor: false, gone };
    }
    const { cursor } = plan.value;
    const hasCursor = cursor !== undefined;
    const place = hasCursor
      ? this.#find(cursor)
      : ok({ adapter: this.#serving.adapter });
    if (!place.ok) {
      return { result: place, hasCursor, gone };
    }
    const { adapter } = place.value;
    const result = await guard(this.services.logger, async () => {
      const opened = await openContext(this.#settings, {
        adapter,
        signal: call.signal,
        onVersionGone: canRepeat => {
          gone.push(canRepeat);
        },
      });
      const wrap = this.#wrapper(adapter);
      return opened.ok
        ? await plan.value.work({ ...place.value, ctx: opened.value.ctx, wrap })
        : opened;
    });
    return { result, adapter, hasCursor, gone };
  }

  /** The adapter that a cursor goes on with. */
  #find(text: string): Result<Pick<Place, 'adapter' | 'cursor'>> {
    const { connectorId, configured } = this.#settings;
    const found = unwrapCursor(text, connectorId);
    if (!found.ok) {
      return found;
    }
    const { adapterId, cursor } = found.value;
    const adapter = configured.adapters.find(one => one.id === adapterId);
    return adapter === undefined
      ? err(createError('cursor_expired'))
      : ok({ adapter, cursor });
  }

  #wrapper({ id }: Adapter): Place['wrap'] {
    const { connectorId } = this.#settings;
    return cursor => wrapCursor(cursor, { connectorId, adapterId: id });
  }

  /** Looks once for another version when the one that was used is gone. */
  async #goOn<T>(
    call: Call<T>,
    { adapter, hasCursor, gone }: Attempt<T>,
  ): Promise<Result<T>> {
    const next = await inspect(this.#settings);
    if (!next.ok || next.value.adapter.id === adapter?.id) {
      return err(createError('unavailable'));
    }
    this.#serving = next.value;
    warnOfEnd(next.value.adapter, this.#settings);
    if (hasCursor) {
      return err(createError('cursor_expired'));
    }
    return gone.includes(false)
      ? err(createError('unavailable'))
      : (await this.#attempt(call)).result;
  }
}

/** Finds out what serves the company, and gives what makes the calls to it. */
export async function openCaller(
  settings: CallerSettings,
): Promise<Result<Caller>> {
  const serving = await inspect(settings);
  return serving.ok ? ok(new HandleCaller(settings, serving.value)) : serving;
}
