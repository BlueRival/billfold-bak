import type { Clock } from '../contract/clock';

export interface Deadline {
  /** Aborts when the time is up. */
  readonly signal: AbortSignal;
  /** Stops the timer. Always call it when the work is over. */
  readonly cancel: () => void;
}

export function startDeadline(clock: Clock, ms: number): Deadline {
  const over = new AbortController();
  const late = new AbortController();
  const expire = async (): Promise<void> => {
    await clock.sleep(ms, over.signal);
    if (!over.signal.aborted) {
      late.abort();
    }
  };
  void expire();
  return {
    signal: late.signal,
    cancel: () => {
      over.abort();
    },
  };
}

/** Waits for the work, but not after the signal aborts. Undefined when it aborted first. */
export async function unlessAborted<T>(
  work: Promise<T>,
  signal: AbortSignal,
): Promise<T | undefined> {
  if (signal.aborted) {
    return undefined;
  }
  const over = new AbortController();
  const aborted = new Promise<undefined>(resolve => {
    const stop = (): void => {
      resolve(undefined);
    };
    signal.addEventListener('abort', stop, { signal: over.signal });
  });
  try {
    return await Promise.race([work, aborted]);
  } finally {
    over.abort();
  }
}
