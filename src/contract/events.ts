import type { ErrorCode } from '../model/errors';

/** One try of one request, for the host's metrics. */
export interface RequestEvent {
  /** What the request was for, for example `invoice.list`. */
  readonly operation: string;
  readonly outcome: 'ok' | ErrorCode;
  /** 1 for the first try. */
  readonly attempt: number;
  readonly durationMs: number;
}

/** Nothing waits for it, and a failure of it does not stop the call. */
export type OnRequest = (event: RequestEvent) => void | Promise<void>;
