import { randomInt } from 'node:crypto';
import type { Clock } from '../contract/clock';
import type { OnRequest } from '../contract/events';
import type { Logger } from '../contract/logger';
import { SYSTEM_CLOCK } from './system-clock';

/** What a host can put in place of the defaults. */
export interface ServiceOptions {
  /** `globalThis.fetch` when it is left out. */
  readonly fetch?: typeof globalThis.fetch;
  /** The clock of the system when it is left out. */
  readonly clock?: Clock;
  /** Nothing is logged when it is left out. */
  readonly logger?: Logger;
  /** Called after each try of a request. */
  readonly onRequest?: OnRequest;
}

export interface Services extends Required<ServiceOptions> {
  /** A number from 0 up to 1, without 1. */
  readonly random: () => number;
}

const FINENESS = 1_000_000;
const random = (): number => randomInt(FINENESS) / FINENESS;
const doNothing = (): void => undefined;

const SILENT: Logger = {
  debug: doNothing,
  info: doNothing,
  warn: doNothing,
  error: doNothing,
};

/** Fills in what the host left out. */
export function resolveServices({
  fetch = globalThis.fetch,
  clock = SYSTEM_CLOCK,
  logger = SILENT,
  onRequest = doNothing,
}: ServiceOptions): Services {
  return { fetch, clock, logger, onRequest, random };
}
