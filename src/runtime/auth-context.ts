import type { AuthContext } from '../contract/context';
import type { Classifier } from '../contract/http';
import { createError } from '../model/errors';
import { err } from '../model/result';
import { createHttpClient } from './http';
import { createMemoryLimiter } from './limiter';
import type { Services } from './services';

// A connector that forgets to say how such a request signs in is told so.
const noToken = async () => await Promise.resolve(err(createError('internal')));
const ignore = (): void => undefined;

/** What a connector has for the requests that get, refresh or end a sign-in. */
export function createAuthContext(
  services: Services,
  {
    signal,
    classify,
  }: { readonly signal: AbortSignal; readonly classify: Classifier },
): AuthContext {
  const { clock, logger } = services;
  const http = createHttpClient({
    ...services,
    signal,
    limiter: createMemoryLimiter(clock),
    limits: [],
    tokens: { current: noToken, replace: noToken },
    onVersionGone: ignore,
    classify,
  });
  return { http, clock, logger };
}
