import type { LimitRule } from '../model/options';

/** One limit that a request counts against. Requests with the same key share the limit. */
export interface Limit {
  readonly key: string;
  readonly rule: Exclude<LimitRule, { readonly kind: 'daily_quota' }>;
}

/** Keeps requests within their limits. */
export interface Limiter {
  /**
   * Waits until a request fits within all of these limits, and counts it. Call the function it
   * returns when the request is done. It rejects when the signal aborts first.
   */
  acquire(limits: readonly Limit[], signal: AbortSignal): Promise<() => void>;
}
