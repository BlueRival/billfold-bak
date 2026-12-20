// The connector contract suite (.agents/connector-contract.md section 10.1).

import type { ConfiguredConnector, Connector } from '../../contract/connector';
import type { Options } from '../../model/options';
import { checkConnector } from '../../runtime/check-connector';
import type { Issue } from '../../runtime/enforce';
import { checkAnswer } from './answers';
import type { Subject } from './answers';
import { checkDelay } from './delay';
import { checkConfigure } from './configure';
import { connectorOf } from './exports';
import { loadFixtures } from './fixtures';
import type { Case, Fixtures } from './fixtures';
import { checkRefresh } from './refresh';

export interface ConnectorContractSetup {
  /** The namespace of the connector package, as `import()` gives it. */
  readonly module: object;
  /** Options that the connector accepts. */
  readonly options: Options;
  /** The folder that holds one folder per adapter, and `auth`. */
  readonly fixtures: Readonly<URL> | string;
}

interface Configured {
  readonly connector: Connector;
  readonly options: Options;
  readonly configured: ConfiguredConnector;
}

type CaseCheck = (subject: Subject, one: Case) => Promise<readonly Issue[]>;

/** Runs a check on each case, with the adapter that its folder names. */
async function eachCase(
  { connector, options, configured }: Configured,
  cases: readonly Case[],
  check: CaseCheck,
): Promise<readonly Issue[]> {
  const found = await Promise.all(
    cases.map(async one => {
      const adapter = configured.adapters.find(
        ({ id }) => id === one.adapterId,
      );
      return adapter === undefined
        ? []
        : await check({ connector, options, configured, adapter }, one);
    }),
  );
  return found.flat();
}

/** The folders of adapters that the connector does not have. */
function strangers(
  { configured }: Configured,
  cases: readonly Case[],
): readonly Issue[] {
  const known = new Set<string>(configured.adapters.map(({ id }) => id));
  const unknown = new Set(
    cases
      .filter(({ adapterId }) => !known.has(adapterId))
      .map(({ adapterId }) => adapterId),
  );
  return [...unknown].map(adapterId => ({
    path: `fixtures/${adapterId}`,
    message: 'No adapter has this id.',
  }));
}

/** Check 5, on each adapter. */
async function checkRefreshes(
  { connector, options, configured }: Configured,
  { cases, auth }: Fixtures,
): Promise<readonly Issue[]> {
  const { refresh } = auth;
  if (refresh === undefined) {
    return [
      {
        path: 'fixtures/auth/refresh.json',
        message: 'Check 5 needs this fixture.',
      },
    ];
  }
  const found = await Promise.all(
    configured.adapters.map(
      async adapter =>
        await checkRefresh(
          { connector, options, configured, adapter },
          cases,
          refresh,
        ),
    ),
  );
  return found.flat();
}

/** Runs every check of the connector contract on a connector package, and gives its faults. */
export async function runConnectorContract({
  module,
  options,
  fixtures,
}: ConnectorContractSetup): Promise<readonly Issue[]> {
  const { connector, issues } = connectorOf(module);
  if (connector === undefined) {
    return issues;
  }
  const loaded = await loadFixtures(fixtures);
  const configured = connector.configure(options);
  const found = [
    ...issues,
    ...checkConnector(connector, options),
    ...checkConfigure(connector, options),
    ...loaded.issues,
  ];
  if (!configured.ok) {
    return found;
  }
  const subject = { connector, options, configured: configured.value };
  return [
    ...found,
    ...(await eachCase(subject, loaded.cases, checkAnswer)),
    ...strangers(subject, loaded.cases),
    ...(await checkRefreshes(subject, loaded)),
    ...(await eachCase(subject, loaded.cases, checkDelay)),
  ];
}
