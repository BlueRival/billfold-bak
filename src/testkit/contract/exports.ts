// Check 11 of the connector contract suite (.agents/connector-contract.md section 10.1): the
// package exports its connector and nothing else.

import { z } from 'zod';
import { ConnectorManifest } from '../../contract/connector';
import type { Connector } from '../../contract/connector';
import { ConfigField } from '../../model/options';
import type { Issue } from '../../runtime/enforce';

const ConnectorShape = z.looseObject({
  manifest: ConnectorManifest,
  configFields: z.array(ConfigField),
  configure: z.custom(value => typeof value === 'function'),
});

const AConnector = z.custom<Connector>(
  value => ConnectorShape.safeParse(value).success,
);

const AnObject = z.looseObject({});

/** Names that Node adds to the namespace of a package built as CommonJS. */
const ADDED = new Set(['default', 'module.exports']);

const MORE = 'The package exports more than its connector.';

interface Found {
  readonly connector?: Connector;
  readonly issues: readonly Issue[];
}

/** True for a name that the module system adds: its value is the exports of the package. */
function isAdded(module: object, name: string, names: readonly string[]) {
  if (name === '__esModule') {
    return true;
  }
  const parsed = AnObject.safeParse(Reflect.get(module, name));
  return (
    ADDED.has(name) &&
    parsed.success &&
    Object.keys(parsed.data).every(key => names.includes(key))
  );
}

/** Takes the connector out of the namespace of a connector package, and names every other export. */
export function connectorOf(module: object): Found {
  const names = Object.keys(module);
  const named = names.find(
    name => AConnector.safeParse(Reflect.get(module, name)).success,
  );
  const issues = names
    .filter(name => name !== named && !isAdded(module, name, names))
    .map(name => ({ path: `module.${name}`, message: MORE }));
  const found = AConnector.safeParse(
    named === undefined ? undefined : Reflect.get(module, named),
  );
  return found.success
    ? { connector: found.data, issues }
    : {
        issues: [
          ...issues,
          { path: 'module', message: 'The package exports no connector.' },
        ],
      };
}
