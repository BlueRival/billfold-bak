import { z } from 'zod';
import type { AdapterId } from '../model/credentials';
import type {
  Capabilities,
  ObjectCapabilities,
  ObjectType,
  ReportCapabilities,
} from '../model/operations';
import type { ReportKind } from '../model/reports';
import type { ConfigField, LimitRule, Options } from '../model/options';
import { ConnectorId } from '../model/primitives';
import type { LocalDate } from '../model/primitives';
import type { Result } from '../model/result';
import type { ConnectorAuth } from './auth';
import type { CallContext } from './context';
import type { CompanyHandler, LedgerHandler, ObjectHandlers } from './handlers';
import type { Classifier } from './http';
import type { ReportHandlers } from './native-reports';

/** What is true of an accounting system whichever version of its API is used. */
export const ConnectorManifest = z
  .strictObject({
    id: ConnectorId,
    /** For a settings form. */
    name: z.string().min(1),
    /** True when the sign-in uses PKCE. */
    pkce: z.boolean(),
  })
  .readonly();
export type ConnectorManifest = z.infer<typeof ConnectorManifest>;

/** `Capabilities` without the operations, which follow from the handlers. */
export interface AdapterCapabilities extends Omit<
  Capabilities,
  'objects' | 'reports'
> {
  readonly objects: {
    readonly [K in ObjectType]?: Omit<ObjectCapabilities, 'operations'>;
  };
  /** Core sets `anyDay` from the handlers. */
  readonly reports: {
    readonly [K in ReportKind]?: Omit<ReportCapabilities, 'anyDay'>;
  };
}

/** One version of the vendor's API. */
export interface Adapter {
  readonly id: AdapterId;
  /** The day on which the vendor ends this version, when it has said so. */
  readonly retiresOn?: LocalDate;
  readonly capabilities: AdapterCapabilities;
  readonly limits: readonly LimitRule[];
  readonly classify: Classifier;
  readonly company: CompanyHandler;
  readonly objects: ObjectHandlers;
  readonly ledger?: LedgerHandler;
  /** The reports the adapter reads from its vendor. Core computes the others. */
  readonly reports?: ReportHandlers;
}

/** Which adapter serves a company, and what that company can do with it. */
export interface Inspection {
  readonly adapterId: AdapterId;
  /** What `capabilitiesOf` gives for the adapter, or less. */
  readonly capabilities: Capabilities;
}

/** A connector with its options. */
export interface ConfiguredConnector {
  readonly auth: ConnectorAuth;
  /** The newest is first. */
  readonly adapters: readonly [Adapter, ...Adapter[]];
  inspect(ctx: CallContext): Promise<Result<Inspection>>;
}

/** One accounting system. A connector package exports one of these and nothing else. */
export interface Connector {
  readonly manifest: ConnectorManifest;
  readonly configFields: readonly ConfigField[];
  /** Checks the options. It sends nothing. The issues name the keys of `configFields`. */
  configure(options: Options): Result<ConfiguredConnector>;
}
