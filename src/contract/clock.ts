/** Where the time comes from. Tests pass a clock of their own and never wait. */
export interface Clock {
  /** The time now, in milliseconds since 1970 in UTC. */
  now(): number;
  /** Waits this long, or until the signal aborts. It never rejects. */
  sleep(ms: number, signal: AbortSignal): Promise<void>;
}
