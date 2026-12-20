import type { Clock } from '../contract/clock';

interface Sleeper {
  readonly wakesAt: number;
  readonly wake: () => void;
}

// Everything that can go on without the clock has gone on when this is over: Node.js runs
// all promise callbacks before it runs an immediate.
async function settle(): Promise<void> {
  await new Promise<void>(resolve => {
    setImmediate(resolve);
  });
}

async function isSettled(work: Promise<void>): Promise<boolean> {
  return await Promise.race([
    work.then(() => true),
    settle().then(() => false),
  ]);
}

/** A clock that moves only when a test moves it. No real time passes. */
export class FakeClock implements Clock {
  #time: number;
  #sleepers: readonly Sleeper[] = [];

  constructor(start = '2026-01-01T00:00:00Z') {
    this.#time = Date.parse(start);
  }

  now(): number {
    return this.#time;
  }

  /** How many sleep now. Zero at the end of a test shows that nothing was left running. */
  get sleeping(): number {
    return this.#sleepers.length;
  }

  async sleep(ms: number, signal: AbortSignal): Promise<void> {
    if (signal.aborted) {
      return;
    }
    await new Promise<void>(wake => {
      const sleeper = { wakesAt: this.#time + ms, wake };
      this.#sleepers = [...this.#sleepers, sleeper];
      signal.addEventListener('abort', () => {
        this.#remove(sleeper);
      });
    });
  }

  /**
   * Waits for the work. Whenever nothing but the clock can move it on, the time jumps to the
   * next sleeper, so the order of events is always the same.
   */
  async run<T>(work: Promise<T>): Promise<T> {
    const ended = work.then(
      () => undefined,
      () => undefined,
    );
    while (!(await isSettled(ended))) {
      const sleeper = this.#next();
      if (sleeper === undefined) {
        throw new Error('The work waits for something that never happens.');
      }
      this.#wake(sleeper);
    }
    return await work;
  }

  /** Moves the time on and wakes everyone whose time has come, in order. */
  async advance(ms: number): Promise<void> {
    const end = this.#time + ms;
    await settle();
    let sleeper = this.#next();
    while (sleeper !== undefined && sleeper.wakesAt <= end) {
      this.#wake(sleeper);
      await settle();
      sleeper = this.#next();
    }
    this.#time = end;
  }

  #next(): Sleeper | undefined {
    return this.#sleepers.toSorted(
      (one, other) => one.wakesAt - other.wakesAt,
    )[0];
  }

  #wake(sleeper: Sleeper): void {
    this.#time = sleeper.wakesAt;
    this.#remove(sleeper);
  }

  #remove(sleeper: Sleeper): void {
    this.#sleepers = this.#sleepers.filter(one => one !== sleeper);
    sleeper.wake();
  }
}
