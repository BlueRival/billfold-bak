import type { ConnectorAuth } from '../../../src/contract/auth';
import type {
  Adapter,
  ConfiguredConnector,
  Connector,
  ConnectorManifest,
} from '../../../src/contract/connector';
import { AdapterId } from '../../../src/model/credentials';
import { createError } from '../../../src/model/errors';
import { ConnectorId } from '../../../src/model/primitives';
import { err, ok } from '../../../src/model/result';

const unused = async () => await Promise.resolve(err(createError('internal')));

/** An adapter without records. */
export function fakeAdapter(change: Partial<Adapter> = {}): Adapter {
  return {
    id: AdapterId.parse('v1'),
    capabilities: {
      contactRoles: 'combined',
      currencies: 'any',
      objects: {},
      reports: {},
    },
    limits: [],
    classify: () => ({ kind: 'ok' }),
    company: { get: unused },
    objects: {},
    ...change,
  };
}

export interface FakeParts extends Partial<
  Pick<ConfiguredConnector, 'adapters' | 'inspect'>
> {
  readonly manifest?: Partial<ConnectorManifest>;
  readonly auth?: Partial<ConnectorAuth>;
}

/** A connector that does nothing but what a test gives it. */
export function fakeConnector({
  manifest = {},
  auth = {},
  adapters = [fakeAdapter()],
  inspect = unused,
}: FakeParts): Connector {
  const { signInUrl = () => 'https://books.test/sign-in' } = auth;
  return {
    manifest: {
      id: ConnectorId.parse('fake'),
      name: 'Fake Books',
      pkce: false,
      ...manifest,
    },
    configFields: [],
    configure: () =>
      ok({
        auth: {
          classify: () => ({ kind: 'ok' }),
          exchange: unused,
          refresh: unused,
          ...auth,
          signInUrl,
        },
        adapters,
        inspect,
      }),
  };
}
