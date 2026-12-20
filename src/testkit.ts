// The entry point for people who test a connector: a mock fetch, a fake clock, a mock logger,
// the connector contract suite that runs a connector on its fixtures, and the client suite that
// every connector must pass unchanged.

export { runClientSuite } from './testkit/client/suite';
export type { ClientSuiteSetup } from './testkit/client/suite';
export { runConnectorContract } from './testkit/contract/run';
export type { ConnectorContractSetup } from './testkit/contract/run';
export type { Issue } from './runtime/enforce';
export { FakeClock } from './testkit/clock';
export { mockFetch } from './testkit/fetch';
export type { Answer, MockFetch, Reply, SentRequest } from './testkit/fetch';
export { mockLogger } from './testkit/logger';
export type { LogEntry, MockLogger } from './testkit/logger';
