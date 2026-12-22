import { format } from 'node:util';
import type { z } from 'zod';
import type { OnRequest, RequestEvent } from '../contract/events';
import type {
  Classification,
  Classifier,
  HttpClient,
  HttpRequest,
  HttpResponse,
} from '../contract/http';
import type { Logger } from '../contract/logger';
import { createError } from '../model/errors';
import type { BillfoldError } from '../model/errors';
import { err, ok } from '../model/result';
import type { Result } from '../model/result';
import { retryDelay } from './retry';
import { sendOnce } from './send';
import type { Failure, Line } from './send';
import { parseJson } from './text';

/** Where the bearer token comes from. */
export interface Tokens {
  current(): Promise<Result<string>>;
  /** Gives another token in place of one that was refused. */
  replace(refused: string): Promise<Result<string>>;
}

export interface HttpSettings extends Line {
  readonly tokens: Tokens;
  readonly random: () => number;
  readonly logger: Logger;
  readonly onRequest: OnRequest;
  /**
   * Called when the vendor has ended the version of its API. `canRepeat` is false when a write
   * that must not be sent twice has gone out through this client.
   */
  readonly onVersionGone: (canRepeat: boolean) => void;
  /** Reads a response when the request brings no classifier of its own. */
  readonly classify: Classifier;
}

/** What a try came to. */
type Meaning =
  | { readonly kind: 'ok'; readonly response: HttpResponse }
  | Exclude<Classification, { readonly kind: 'ok' }>;

interface Try {
  readonly request: HttpRequest;
  readonly attempt: number;
  readonly startedAt: number;
  /** Undefined when no response came. */
  readonly status?: number;
  readonly meaning: Meaning;
}

type Refusal = Omit<Extract<Meaning, { readonly kind: 'error' }>, 'kind'>;

const NO_TOKEN: Result<string> = ok('');

function toMeaning(
  answer: HttpResponse | Failure,
  classify: Classifier,
): Meaning {
  if (typeof answer === 'string') {
    return answer === 'aborted'
      ? { kind: 'error', code: answer }
      : { kind: 'retry', reason: answer };
  }
  const meaning = classify(answer);
  return meaning.kind === 'ok' ? { kind: 'ok', response: answer } : meaning;
}

function toOutcome(meaning: Meaning): RequestEvent['outcome'] {
  switch (meaning.kind) {
    case 'ok':
      return 'ok';
    case 'retry':
      return meaning.reason;
    case 'version_gone':
      return 'unavailable';
    case 'error':
    default:
      return meaning.code;
  }
}

function toError(refusal: Refusal): BillfoldError {
  const { code, paths, retryAfterMs } = refusal;
  const message = 'The accounting system refused this value.';
  return createError(code, {
    ...(code === 'rejected' ? { reason: refusal.reason ?? 'other' } : {}),
    ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
    ...(paths === undefined
      ? {}
      : { issues: paths.map(path => ({ path, message })) }),
  });
}

class Client implements HttpClient {
  readonly #settings: HttpSettings;
  #canRepeat = true;

  constructor(settings: HttpSettings) {
    this.#settings = settings;
  }

  async json<T>(
    request: HttpRequest,
    schema: z.ZodType<T>,
    classify?: Classifier,
  ): Promise<Result<{ readonly value: T; readonly response: HttpResponse }>> {
    const answer = await this.text(request, classify);
    if (!answer.ok) {
      return answer;
    }
    const response = answer.value;
    const parsed = parseJson(response.bodyText, schema);
    if (parsed?.success === true) {
      return ok({ value: parsed.data, response });
    }
    const { operation } = request;
    const issues = parsed?.error.issues ?? [];
    this.#settings.logger.debug('response_invalid', {
      operation,
      paths: issues.map(issue => issue.path.join('.')).join(' '),
    });
    return err(createError('response_invalid', { operation }));
  }

  async text(
    request: HttpRequest,
    classify: Classifier = this.#settings.classify,
  ): Promise<Result<HttpResponse>> {
    const result = await this.#send(request, classify);
    const { operation } = request;
    return result.ok ? result : err({ ...result.error, operation });
  }

  async #send(
    request: HttpRequest,
    classify: Classifier,
  ): Promise<Result<HttpResponse>> {
    const { tokens } = this.#settings;
    const usesToken = (request.auth ?? 'bearer') === 'bearer';
    let token = usesToken ? await tokens.current() : NO_TOKEN;
    let mayReplace = usesToken;
    for (let attempt = 1; token.ok; attempt += 1) {
      const tried = await this.#try(request, attempt, {
        token: token.value,
        classify,
      });
      if (mayReplace && tried.status === 401) {
        mayReplace = false;
        token = await tokens.replace(token.value);
        continue;
      }
      const result = await this.#conclude(tried);
      if (result !== 'again') {
        return result;
      }
    }
    return token;
  }

  async #try(
    request: HttpRequest,
    attempt: number,
    {
      token,
      classify,
    }: { readonly token: string; readonly classify: Classifier },
  ): Promise<Try> {
    this.#canRepeat &&= request.retrySafe;
    const startedAt = this.#settings.clock.now();
    const answer = await sendOnce(this.#settings, request, token);
    const tried = {
      request,
      attempt,
      startedAt,
      ...(typeof answer === 'string' ? {} : { status: answer.status }),
      meaning: toMeaning(answer, classify),
    };
    this.#report(tried);
    return tried;
  }

  /** What the call returns after this try. Before it says `again`, it waits. */
  async #conclude(tried: Try): Promise<Result<HttpResponse> | 'again'> {
    const { meaning } = tried;
    switch (meaning.kind) {
      case 'ok':
        return ok(meaning.response);
      case 'version_gone':
        this.#settings.onVersionGone(this.#canRepeat);
        return err(createError('unavailable'));
      case 'error':
        return err(toError(meaning));
      case 'retry':
      default:
        return await this.#wait(tried, meaning);
    }
  }

  async #wait(
    { request, attempt }: Try,
    { reason, afterMs }: Extract<Meaning, { readonly kind: 'retry' }>,
  ): Promise<Result<never> | 'again'> {
    const { clock, random, signal } = this.#settings;
    const delay = request.retrySafe
      ? retryDelay({ attempt, afterMs, random })
      : undefined;
    if (delay === undefined) {
      const wait = afterMs === undefined ? {} : { retryAfterMs: afterMs };
      return err(toError({ code: reason, ...wait }));
    }
    await clock.sleep(delay, signal);
    return signal.aborted ? err(createError('aborted')) : 'again';
  }

  #report({ request, attempt, startedAt, status, meaning }: Try): void {
    const { logger, clock } = this.#settings;
    const { operation } = request;
    const outcome = toOutcome(meaning);
    const durationMs = clock.now() - startedAt;
    const vendorCode =
      meaning.kind === 'error' ? meaning.vendorCode : undefined;
    logger.debug('request_answered', {
      operation,
      attempt,
      outcome,
      ...(status === undefined ? {} : { status }),
      ...(vendorCode === undefined ? {} : { vendorCode }),
    });
    void this.#tellHost({ operation, outcome, attempt, durationMs });
  }

  async #tellHost(event: RequestEvent): Promise<void> {
    const { onRequest, logger } = this.#settings;
    try {
      await onRequest(event);
    } catch (error) {
      logger.error('on_request_failed', { error: format('%s', error) });
    }
  }
}

/** A client for the requests of one call. */
export function createHttpClient(settings: HttpSettings): HttpClient {
  return new Client(settings);
}
