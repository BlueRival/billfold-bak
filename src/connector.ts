// The entry point for people who write a connector: the contract, and the helpers it needs.
// The types and schemas of records come from the main entry point.

export type * from './contract/auth';
export type * from './contract/clock';
export * from './contract/connector';
export type * from './contract/context';
export type * from './contract/handlers';
export type * from './contract/http';
export type * from './contract/logger';
export * from './contract/native-reports';
export { AdapterId, Credentials, Tenant } from './model/credentials';
export { createError } from './model/errors';
export type { ErrorDetails } from './model/errors';
export { ConnectorId } from './model/primitives';
export { err, ok } from './model/result';
export type { Result } from './model/result';
export { capabilitiesOf } from './runtime/capabilities';
export { checkConnector } from './runtime/check-connector';
export { decodeCursor, encodeCursor } from './runtime/cursor';
export type { CursorFields } from './runtime/cursor';
