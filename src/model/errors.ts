import { z } from 'zod';

/** What went wrong, in terms that are the same for every accounting system. */
export const ErrorCode = z.enum([
  /** The input does not match the unified schema. */
  'validation_failed',
  /** The call is outside this connection's capabilities. */
  'unsupported',
  /** The connector refuses its options. */
  'config_invalid',
  /** The user must sign in again. */
  'auth_required',
  /** The user's role or the granted access does not allow the call. */
  'permission_denied',
  /** The company's plan or the app's access tier does not allow the call. */
  'plan_restricted',
  'not_found',
  /** The record has changed since the version that was expected. */
  'conflict',
  /** A rule of the company's books refuses the change. `reason` says which. */
  'rejected',
  /** The list cannot go on from this cursor and must be started again. */
  'cursor_expired',
  /** A limit over a short time. */
  'rate_limited',
  /** A daily or monthly quota. */
  'quota_exhausted',
  /** An outage or a network failure. */
  'unavailable',
  'timeout',
  /** The caller's own abort signal stopped the call. */
  'aborted',
  /** The accounting system sent something that cannot be understood. */
  'response_invalid',
  /** A fault in Billfold or in a connector. */
  'internal',
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

/** Why the accounting system refused a change, in accounting terms. */
export const RejectionReason = z.enum([
  'period_closed',
  'duplicate_number',
  'duplicate_name',
  'account_not_allowed',
  'record_inactive',
  'record_in_use',
  'record_locked',
  'already_paid',
  'over_allocated',
  'tax_not_allowed',
  'other',
]);
export type RejectionReason = z.infer<typeof RejectionReason>;

/** An outcome that is not a success. It never says which accounting system it came from. */
export const BillfoldError = z
  .strictObject({
    code: ErrorCode,
    message: z.string().min(1),
    /** Present when the code is `rejected`. */
    reason: RejectionReason.exactOptional(),
    /** True when the same call may succeed later with nothing changed. */
    retryable: z.boolean(),
    /** How long to wait before another try, when the accounting system says. */
    retryAfterMs: z.int().nonnegative().exactOptional(),
    /** What was asked for, for example `invoice.create`. */
    operation: z.string().exactOptional(),
    /** Each part of the input that is wrong, by its path. */
    issues: z
      .array(
        z.strictObject({ path: z.string(), message: z.string() }).readonly(),
      )
      .readonly()
      .exactOptional(),
  })
  .readonly();
export type BillfoldError = z.infer<typeof BillfoldError>;

type Meaning = Pick<BillfoldError, 'message' | 'retryable'>;

const stop = (message: string): Meaning => ({ message, retryable: false });
const later = (message: string): Meaning => ({ message, retryable: true });

const MEANING: Readonly<Record<ErrorCode, Meaning>> = {
  validation_failed: stop(
    'The input is not valid. "issues" names each part that is wrong.',
  ),
  unsupported: stop(
    'This connection cannot do what was asked. "issues" names each part it cannot do, and capabilities() lists what it can do.',
  ),
  config_invalid: stop(
    'The connector options are not valid. "issues" names each option that is wrong.',
  ),
  auth_required: stop(
    'The sign-in is not valid any more. The user must sign in again.',
  ),
  permission_denied: stop(
    'The role of the signed-in user, or the access that was granted, does not allow this.',
  ),
  plan_restricted: stop(
    "The company's plan, or the access tier of this app, does not allow this.",
  ),
  not_found: stop('It does not exist, or this sign-in cannot reach it.'),
  conflict: stop(
    'The record has changed since it was read. Read it again, then repeat the change.',
  ),
  rejected: stop(
    'The accounting system refused the change because of a rule of the company\'s books. "reason" says which.',
  ),
  cursor_expired: stop(
    'The list cannot go on from this cursor. Start the list again.',
  ),
  rate_limited: later('Too many requests in a short time. Try again later.'),
  quota_exhausted: later(
    'The daily or monthly quota of requests is used up. Try again after it starts over.',
  ),
  unavailable: later(
    'The accounting system could not be reached. A change may have been made all the same, so read the record before repeating one.',
  ),
  timeout: later(
    'The accounting system did not answer in time. A change may have been made all the same, so read the record before repeating one.',
  ),
  aborted: stop(
    'The abort signal stopped the call. A change may have been made all the same, so read the record before repeating one.',
  ),
  response_invalid: stop(
    'The accounting system sent data that Billfold does not understand. Please report it.',
  ),
  internal: stop('A fault in Billfold stopped the call. Please report it.'),
};

/** What is known about an error besides its code. */
export type ErrorDetails = Omit<BillfoldError, 'code' | keyof Meaning>;

/** Builds an error. Its message depends on the code alone. */
export function createError(
  code: ErrorCode,
  details: ErrorDetails = {},
): BillfoldError {
  return { code, ...MEANING[code], ...details };
}
