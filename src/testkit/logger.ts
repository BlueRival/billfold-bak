import type { LogFields, Logger } from '../contract/logger';

export interface LogEntry {
  readonly level: keyof Logger;
  readonly event: string;
  readonly fields: LogFields;
}

export interface MockLogger extends Logger {
  readonly entries: readonly LogEntry[];
}

/** A logger that keeps what it is given. */
export function mockLogger(): MockLogger {
  const entries: LogEntry[] = [];
  const keep =
    (level: keyof Logger) =>
    (event: string, fields: LogFields): void => {
      entries.push({ level, event, fields });
    };
  return {
    entries,
    debug: keep('debug'),
    info: keep('info'),
    warn: keep('warn'),
    error: keep('error'),
  };
}
