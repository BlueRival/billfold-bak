import type { JsonValue } from '../contract/http';

export interface SentRequest {
  readonly method: string;
  readonly url: string;
  /** By their names in lower case. */
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export interface Reply {
  readonly status?: number;
  readonly headers?: Readonly<Record<string, string>>;
  /** A value is sent as JSON, and a text as it is. */
  readonly body?: JsonValue;
}

/** How the mock answers a request: a reply, no network, or no answer at all. */
export type Answer = Reply | 'no_network' | 'silence';

export interface MockFetch {
  readonly fetch: typeof globalThis.fetch;
  /** Every request so far, oldest first. */
  readonly sent: readonly SentRequest[];
}

async function untilAborted(signal: AbortSignal): Promise<never> {
  return await new Promise<never>((_resolve, reject) => {
    signal.addEventListener('abort', () => {
      reject(new DOMException('The request was aborted.', 'AbortError'));
    });
  });
}

function toResponse({
  status = 200,
  headers = {},
  body = '',
}: Reply): Response {
  const text =
    body === null || typeof body === 'string' ? body : JSON.stringify(body);
  return new Response(text, { status, headers });
}

/** A mock of `fetch`. It behaves like the real one when its signal aborts. */
export function mockFetch(
  answer: (request: SentRequest) => Answer | Promise<Answer>,
): MockFetch {
  const sent: SentRequest[] = [];
  return {
    sent,
    fetch: async (input, init) => {
      const request = new Request(input, init);
      request.signal.throwIfAborted();
      const seen = {
        method: request.method,
        url: request.url,
        headers: Object.fromEntries(request.headers),
        body: await request.text(),
      };
      sent.push(seen);
      const given = await answer(seen);
      if (given === 'no_network') {
        throw new TypeError('fetch failed');
      }
      return given === 'silence'
        ? await untilAborted(request.signal)
        : toResponse(given);
    },
  };
}
