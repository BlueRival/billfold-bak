// The connector contract suite (.agents/connector-contract.md section 10.1).

import type { ConfiguredConnector, Connector } from '../../contract/connector';
import type { Options } from '../../model/options';
import { checkConnector } from '../../runtime/check-connector';
import type { Issue } from '../../runtime/enforce';
import { checkAnswer } from './answers';
import type { Subject } from './answers';
import { withCompany } from './company';
import { checkDeclared } from './declared';
import { checkDelay } from './delay';
import { checkConfigure } from './configure';
import { connectorOf } from './exports';
import { checkIds } from './ids';
import { checkLeaks } from './leaks';
import { loadFixtures } from './fixtures';
import type { Case, Fixtures } from './fixtures';
import { checkPages } from './pages';
import { checkReads } from './reads';
import { checkRefresh } from './refresh';
import { checkRequests } from './request';
import { checkWrites } from './writes';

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

/** Each adapter, with the company that its fixtures give. */
async function subjectsOf(
  { connector, options, configured }: Configured,
  cases: readonly Case[],
): Promise<readonly Subject[]> {
  return await Promise.all(
    configured.adapters.map(
      async adapter =>
        await withCompany({ connector, options, configured, adapter }, cases),
    ),
  );
}

/**
 * Runs a check on each case, with the adapter that its folder names. A company fixture is
 * checked on the adapter as it is, so its own answer gives the company.
 */
async function eachCase(
  subject: Configured,
  cases: readonly Case[],
  check: CaseCheck,
): Promise<readonly Issue[]> {
  const subjects = await subjectsOf(subject, cases);
  const found = await Promise.all(
    cases.map(async one => {
      const index = subject.configured.adapters.findIndex(
        ({ id }) => id === one.adapterId,
      );
      const adapter = subject.configured.adapters[index];
      const known = subjects[index];
      if (adapter === undefined || known === undefined) {
        return [];
      }
      return await check(
        one.object === 'company' ? { ...subject, adapter } : known,
        one,
      );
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

type AdapterCheck = (
  subject: Subject,
  cases: readonly Case[],
) => Promise<readonly Issue[]>;

/** Runs a check on each adapter, with every case. */
async function eachAdapter(
  subject: Configured,
  cases: readonly Case[],
  check: AdapterCheck,
): Promise<readonly Issue[]> {
  const subjects = await subjectsOf(subject, cases);
  const found = await Promise.all(
    subjects.map(async known => await check(known, cases)),
  );
  return found.flat();
}

/** Check 5, on each adapter as it is, since a refresh is about the requests it sends. */
async function checkRefreshes(
  { connector, options, configured }: Configured,
  { cases, auth }: Fixtures,
): Promise<readonly Issue[]> {
  const { refresh } = auth;
  return refresh === undefined
    ? [
        {
          path: 'fixtures/auth/refresh.json',
          message: 'Check 5 needs this fixture.',
        },
      ]
    : (
        await Promise.all(
          configured.adapters.map(
            async adapter =>
              await checkRefresh(
                { connector, options, configured, adapter },
                cases,
                refresh,
              ),
          ),
        )
      ).flat();
}

/** The checks that call the adapters with the fixtures, in the order of their faults. */
async function checkCases(
  subject: Configured,
  loaded: Fixtures,
): Promise<readonly Issue[]> {
  const { cases } = loaded;
  return [
    ...(await eachCase(subject, cases, checkAnswer)),
    ...strangers(subject, cases),
    ...checkDeclared(subject.configured.adapters, cases),
    ...(await eachAdapter(subject, cases, checkPages)),
    ...(await eachAdapter(subject, cases, checkRequests)),
    ...(await checkRefreshes(subject, loaded)),
    ...(await eachAdapter(subject, cases, checkReads)),
    ...(await eachAdapter(subject, cases, checkWrites)),
    ...(await eachAdapter(subject, cases, checkLeaks)),
    ...(await checkIds(await subjectsOf(subject, cases), cases)),
    ...(await eachCase(subject, cases, checkDelay)),
  ];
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
  return [...found, ...(await checkCases(subject, loaded))];
}
