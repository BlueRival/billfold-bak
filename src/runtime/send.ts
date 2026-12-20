import type { Clock } from '../contract/clock';
import type {
  HttpAuth,
  HttpBody,
  HttpRequest,
  HttpResponse,
} from '../contract/http';
import type { Limit, Limiter } from '../contract/limiter';
import { startDeadline } from './deadline';

const TIMEOUT_MS = 30_000;

/** What it takes to send one request. */
export interface Line {
  readonly fetch: typeof globalThis.fetch;
  readonly clock: Clock;
  readonly limiter: Limiter;
  readonly limits: readonly Limit[];
  /** The signal of the caller. */
  readonly signal: AbortSignal;
  /** How long a request that sets no time of its own may take. */
  readonly timeoutMs?: number | undefined;
}

/** Why no response came. */
export type Failure = 'aborted' | 'timeout' | 'unavailable';

interface Content {
  readonly type: string;
  readonly text: string;
}

function toContent(body: HttpBody): Content {
  switch (body.kind) {
    case 'json':
      return { type: 'application/json', text: JSON.stringify(body.value) };
    case 'form':
      return {
        type: 'application/x-www-form-urlencoded',
        text: new URLSearchParams(body.value).toString(),
      };
    case 'text':
    default:
      return { type: body.contentType, text: body.value };
  }
}

function toUrl({ url, query = {} }: HttpRequest): string {
  const full = new URL(url);
  for (const [name, value] of Object.entries(query)) {
    full.searchParams.append(name, value);
  }
  // Every server reads %20 as a space. Some read + as a plus sign.
  full.search = full.search.replaceAll('+', '%20');
  return full.href;
}

function toAuthorization(auth: HttpAuth, token: string): string | undefined {
  if (auth === 'none') {
    return undefined;
  }
  if (auth === 'bearer') {
    return `Bearer ${token}`;
  }
  const pair = Buffer.from(`${auth.user}:${auth.password}`, 'utf8');
  return `Basic ${pair.toString('base64')}`;
}

interface Init {
  readonly method: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
}

function toInit(request: HttpRequest, token: string): Init {
  const headers = new Headers(request.headers);
  const authorization = toAuthorization(request.auth ?? 'bearer', token);
  if (authorization !== undefined) {
    headers.set('authorization', authorization);
  }
  const { method } = request;
  if (request.body === undefined) {
    return { method, headers: Object.fromEntries(headers) };
  }
  const { type, text } = toContent(request.body);
  headers.set('content-type', type);
  return { method, headers: Object.fromEntries(headers), body: text };
}

async function exchange(
  { fetch, limiter, limits }: Line,
  url: string,
  init: Init & { readonly signal: AbortSignal },
): Promise<HttpResponse> {
  const release = await limiter.acquire(limits, init.signal);
  try {
    const response = await fetch(url, init);
    return {
      status: response.status,
      headers: Object.fromEntries(response.headers),
      bodyText: await response.text(),
    };
  } finally {
    release();
  }
}

/** Sends the request once, and reads the whole response. */
export async function sendOnce(
  line: Line,
  request: HttpRequest,
  token: string,
): Promise<HttpResponse | Failure> {
  // Made out here, so that a mistake in the request is not taken for a network failure.
  const url = toUrl(request);
  const init = toInit(request, token);
  const deadline = startDeadline(
    line.clock,
    request.timeoutMs ?? line.timeoutMs ?? TIMEOUT_MS,
  );
  const signal = AbortSignal.any([line.signal, deadline.signal]);
  try {
    return await exchange(line, url, { ...init, signal });
  } catch {
    if (line.signal.aborted) {
      return 'aborted';
    }
    return deadline.signal.aborted ? 'timeout' : 'unavailable';
  } finally {
    deadline.cancel();
  }
}
