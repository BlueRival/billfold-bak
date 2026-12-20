// Opens a handle on one adapter of a connector, the way a host opens one, with the mock fetch
// in place of the network and the fake clock. Each check of the connector contract
// suite (.agents/connector-contract.md section 10.1) drives an adapter through it.

import type { ConnectorAuth } from '../../contract/auth';
import type {
  Adapter,
  ConfiguredConnector,
  Connector,
} from '../../contract/connector';
import { CredentialsPayload } from '../../model/credentials';
import type { UpdateCredentials } from '../../contract/update-credentials';
import type { Options, SavedCredentials } from '../../model/options';
import { ok } from '../../model/result';
import type { Result } from '../../model/result';
import { capabilitiesOf } from '../../runtime/capabilities';
import { connect } from '../../runtime/connect';
import type { Connection } from '../../runtime/connection';
import { packCredentials } from '../../runtime/credentials';
import { FakeClock } from '../clock';
import { mockFetch } from '../fetch';
import type { Answer, SentRequest } from '../fetch';
import { mockLogger } from '../logger';

/** The company of every handle that the suite opens. */
export const COMPANY_ID = 'company-1';

const EXPIRES = '2027-01-01T00:00:00Z';

export interface Drive {
  readonly connector: Connector;
  readonly options: Options;
  /** What `configure` gave for the options. */
  readonly configured: ConfiguredConnector;
  readonly adapter: Adapter;
  /** How the vendor answers each request, sent at `now` on the fake clock. */
  readonly answer: (request: SentRequest, now: number) => Answer;
  /** In place of the refresh of the connector, since the check is not about sign-in. */
  readonly refresh: ConnectorAuth['refresh'];
}

const credentialsFor = ({ manifest }: Connector) =>
  packCredentials(
    CredentialsPayload.parse({
      layout: 1,
      connectorId: manifest.id,
      grantId: 'grant-1',
      access: 'read_write',
      credentials: {
        accessToken: 'access-1',
        accessTokenExpiresAt: EXPIRES,
        refreshToken: 'refresh-1',
        attributes: {},
      },
      tenants: [{ tenantId: COMPANY_ID, attributes: {} }],
    }),
  );

/** Keeps the saved credentials, one change after the other, as the host's lock does. */
function keepCredentials(first: SavedCredentials): UpdateCredentials {
  let saved = Promise.resolve(first);
  return async change => {
    saved = saved.then(change);
    return await saved;
  };
}

/** The connector as it is configured, with only one adapter, which serves every company. */
function onlyAdapter({
  connector,
  configured,
  adapter,
  refresh,
}: Drive): Connector {
  const narrow: ConfiguredConnector = {
    auth: {
      ...configured.auth,
      refresh,
    },
    adapters: [adapter],
    inspect: async () =>
      await Promise.resolve(
        ok({ adapterId: adapter.id, capabilities: capabilitiesOf(adapter) }),
      ),
  };
  return { ...connector, configure: () => ok(narrow) };
}

/**
 * Opens a handle on one adapter and does the work on it, while the fake clock moves only when
 * nothing else can. Gives the error of `connect` when it cannot open the handle.
 */
export async function onHandle<T>(
  setup: Drive,
  work: (books: Connection) => Promise<T>,
): Promise<Result<T>> {
  const clock = new FakeClock();
  const books = await clock.run(
    connect({
      connector: onlyAdapter(setup),
      options: setup.options,
      credentials: credentialsFor(setup.connector),
      companyId: COMPANY_ID,
      updateCredentials: keepCredentials(credentialsFor(setup.connector)),
      fetch: mockFetch(request => setup.answer(request, clock.now())).fetch,
      clock,
      logger: mockLogger(),
    }),
  );
  return books.ok ? ok(await clock.run(work(books.value))) : books;
}
