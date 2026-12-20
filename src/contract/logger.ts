export type LogFields = Readonly<Record<string, string | number | boolean>>;

type Log = (event: string, fields: LogFields) => void;

/** Where events go that help a person find a fault. The name of an event does not change. */
export interface Logger {
  readonly debug: Log;
  readonly info: Log;
  readonly warn: Log;
  readonly error: Log;
}
