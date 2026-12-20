// The connector contract suite (.agents/connector-contract.md section 10.1).

import type { ConfiguredConnector, Connector } from '../../contract/connector';
import type { Options } from '../../model/options';
import { checkConnector } from '../../runtime/check-connector';
import type { Issue } from '../../runtime/enforce';
import { checkAnswer } from './answers';
import { checkConfigure } from './configure';
import { connectorOf } from './exports';
import { loadFixtures } from './fixtures';
import type { Case } from './fixtures';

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

/** Checks 1 and 2, on each case, with the adapter that its folder names. */
async function checkAnswers(
  { connector, options, configured }: Configured,
  cases: readonly Case[],
): Promise<readonly Issue[]> {
  const { adapters } = configured;
  const answers = await Promise.all(
    cases.map(async one => {
      const adapter = adapters.find(({ id }) => id === one.adapterId);
      return adapter === undefined
        ? [
            {
              path: `fixtures/${one.adapterId}`,
              message: 'No adapter has this id.',
            },
          ]
        : await checkAnswer({ connector, options, configured, adapter }, one);
    }),
  );
  return answers.flat();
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
  const answers = await checkAnswers(
    { connector, options, configured: configured.value },
    loaded.cases,
  );
  return [...found, ...answers];
}
