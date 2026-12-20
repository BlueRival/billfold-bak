import { z } from 'zod';
import { ConnectorManifest } from '../contract/connector';
import type { ConfiguredConnector, Connector } from '../contract/connector';
import { Options } from '../model/options';
import type { Result } from '../model/result';
import { BillfoldUsageError } from '../model/usage-error';
import { validate } from './validate';

// What tells a connector from anything else that plain JavaScript can pass.
const ConnectorLike = z.looseObject({
  manifest: ConnectorManifest,
  configure: z.instanceof(Function),
});

/** Gets the connector ready for use with its options. */
export function configure(
  connector: Connector,
  options: Options,
): Result<ConfiguredConnector> {
  if (!ConnectorLike.safeParse(connector).success) {
    throw new BillfoldUsageError(
      '"connector" is not a connector. Pass the value that a connector package exports.',
    );
  }
  const checked = validate(Options, options, 'config_invalid');
  return checked.ok ? connector.configure(checked.value) : checked;
}
