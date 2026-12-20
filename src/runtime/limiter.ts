import type { Clock } from '../contract/clock';
import type { Limit, Limiter } from '../contract/limiter';
import { SYSTEM_CLOCK } from './system-clock';

/** What counts against one key now. */
interface Use {
  /** When each request came in, for a rate rule. The oldest is first. */
  readonly times: readonly number[];
  /** How many requests are not done yet. */
  readonly open: number;
  /** When none of the times counts any more. */
  readonly endsAt: number;
}

interface Waiter {
  readonly limits: readonly Limit[];
  readonly enter: () => void;
}

const NO_USE: Use = { times: [], open: 0, endsAt: 0 };

/** When a request fits within the limit. Infinity when only the end of another one helps. */
function fitsAt({ rule }: Limit, use: Use, now: number): number {
  if (rule.kind === 'concurrency') {
    return use.open < rule.limit ? now : Infinity;
  }
  // The request that must have left the window before one more fits.
  const blocking = use.times.at(-rule.limit);
  return blocking === undefined ? now : blocking + rule.windowMs;
}

class MemoryLimiter implements Limiter {
  readonly #clock: Clock;
  readonly #uses = new Map<string, Use>();
  #waiters: readonly Waiter[] = [];
  #alarm = new AbortController();

  constructor(clock: Clock) {
    this.#clock = clock;
  }

  async acquire(
    limits: readonly Limit[],
    signal: AbortSignal,
  ): Promise<() => void> {
    signal.throwIfAborted();
    const entered = await new Promise<boolean>(resolve => {
      const leave = (): void => {
        this.#remove(waiter);
        this.#admit();
        resolve(false);
      };
      const enter = (): void => {
        signal.removeEventListener('abort', leave);
        resolve(true);
      };
      const waiter = { limits, enter };
      signal.addEventListener('abort', leave, { once: true });
      this.#waiters = [...this.#waiters, waiter];
      this.#admit();
    });
    if (!entered) {
      signal.throwIfAborted();
    }
    return this.#releaseOnce(limits);
  }

  #releaseOnce(limits: readonly Limit[]): () => void {
    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      for (const limit of limits) {
        this.#change(limit, use => ({ ...use, open: use.open - 1 }));
      }
      this.#admit();
    };
  }

  /** Lets in everyone who fits, in order. Nobody passes one who waits for the same limit. */
  #admit(): void {
    const now = this.#clock.now();
    const taken = new Set<string>();
    let next = Infinity;
    for (const waiter of this.#waiters) {
      const blocked = waiter.limits.some(limit => taken.has(limit.key));
      const at = blocked ? Infinity : this.#fitsAllAt(waiter, now);
      if (at <= now) {
        this.#enter(waiter, now);
        continue;
      }
      next = Math.min(next, at);
      for (const limit of waiter.limits) {
        taken.add(limit.key);
      }
    }
    this.#setAlarm(next - now);
  }

  #fitsAllAt(waiter: Waiter, now: number): number {
    return Math.max(
      now,
      ...waiter.limits.map(limit =>
        fitsAt(limit, this.#uses.get(limit.key) ?? NO_USE, now),
      ),
    );
  }

  #enter(waiter: Waiter, now: number): void {
    this.#remove(waiter);
    for (const limit of waiter.limits) {
      this.#change(limit, use => ({
        ...use,
        times: [...use.times, now],
        open: use.open + 1,
      }));
    }
    waiter.enter();
  }

  #remove(waiter: Waiter): void {
    this.#waiters = this.#waiters.filter(one => one !== waiter);
  }

  /** Stores the new use of a key, without what no longer counts. */
  #change({ key, rule }: Limit, change: (use: Use) => Use): void {
    const now = this.#clock.now();
    const windowMs = rule.kind === 'rate' ? rule.windowMs : 0;
    const use = change(this.#uses.get(key) ?? NO_USE);
    const times = use.times.filter(time => time + windowMs > now);
    // Last in the map, so that the keys nobody uses any more come first.
    this.#uses.delete(key);
    this.#uses.set(key, { ...use, times, endsAt: now + windowMs });
    this.#forgetUnused(now);
  }

  #forgetUnused(now: number): void {
    for (const [key, use] of this.#uses) {
      if (use.open > 0 || use.endsAt > now) {
        return;
      }
      this.#uses.delete(key);
    }
  }

  /** Looks again after this time, in place of any time set before. */
  #setAlarm(ms: number): void {
    this.#alarm.abort();
    this.#alarm = new AbortController();
    if (ms !== Infinity) {
      void this.#lookAgain(ms, this.#alarm.signal);
    }
  }

  async #lookAgain(ms: number, signal: AbortSignal): Promise<void> {
    await this.#clock.sleep(ms, signal);
    if (!signal.aborted) {
      this.#admit();
    }
  }
}

/** A limiter that counts in the memory of this process. */
export function createMemoryLimiter(clock: Clock): Limiter {
  return new MemoryLimiter(clock);
}

/** Makes a limiter for `connect`. Handles that share an account or an app share one. */
export function createLimiter(): Limiter {
  return createMemoryLimiter(SYSTEM_CLOCK);
}
