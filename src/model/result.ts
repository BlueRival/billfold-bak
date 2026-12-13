import type { BillfoldError } from './errors';

/** What a call returns: its value, or the reason there is none. */
export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: BillfoldError };

/** A result with a value. */
export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

/** A result with an error. */
export function err(error: BillfoldError): Result<never> {
  return { ok: false, error };
}
