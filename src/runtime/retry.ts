const MOST_TRIES = 4;
const FIRST_MS = 500;
const LONGEST_MS = 30_000;
/** The longest delay asked by a vendor that a call waits for. A longer one ends the call. */
export const LONGEST_FROM_VENDOR_MS = 120_000;

interface FailedTry {
  /** 1 for the first try. */
  readonly attempt: number;
  /** How long the vendor says to wait. */
  readonly afterMs?: number | undefined;
  /** A number from 0 up to 1, without 1. */
  readonly random: () => number;
}

/**
 * How long to wait before the next try. Undefined when there must be no other try. The wait is
 * a random part of a time that doubles, so that callers who failed together do not come back
 * together.
 */
export function retryDelay(failed: FailedTry): number | undefined {
  if (failed.attempt >= MOST_TRIES) {
    return undefined;
  }
  if (failed.afterMs !== undefined) {
    return failed.afterMs <= LONGEST_FROM_VENDOR_MS
      ? failed.afterMs
      : undefined;
  }
  const most = Math.min(LONGEST_MS, FIRST_MS * 2 ** (failed.attempt - 1));
  return Math.round(most * failed.random());
}
