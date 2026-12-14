import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Connector } from '../../../src/contract/connector';
import { createError } from '../../../src/model/errors';
import { Options } from '../../../src/model/options';
import { ConnectorId } from '../../../src/model/primitives';
import { err } from '../../../src/model/result';
import { BillfoldUsageError } from '../../../src/model/usage-error';
import { configure } from '../../../src/runtime/setup';

const refused = err(createError('config_invalid'));
const MANIFEST = {
  id: ConnectorId.parse('fake'),
  name: 'Fake Books',
  pkce: false,
};

// What plain JavaScript can pass, where the compiler stops TypeScript.
const asOptions = z.custom<Options>(() => true);
const asConnector = z.custom<Connector>(() => true);

function setup() {
  const seen: Options[] = [];
  const connector: Connector = {
    manifest: MANIFEST,
    configFields: [],
    configure: options => {
      seen.push(options);
      return refused;
    },
  };
  return { connector, seen };
}

describe('configure', () => {
  it('gives the options to the connector and returns its answer', () => {
    const { connector, seen } = setup();
    expect(configure(connector, { clientId: 'a' })).toBe(refused);
    expect(seen).toEqual([{ clientId: 'a' }]);
  });

  it('refuses options that are not texts before the connector sees them', () => {
    const { connector, seen } = setup();
    const options = asOptions.parse({ clientId: 1 });
    expect(configure(connector, options)).toMatchObject({
      error: { code: 'config_invalid', issues: [{ path: 'clientId' }] },
    });
    expect(seen).toEqual([]);
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['the module of the package', { fake: setup().connector }],
    ['a connector without a manifest', { ...setup().connector, manifest: {} }],
    ['a manifest alone', { manifest: MANIFEST }],
  ])('throws when it gets %s', (_name, wrong) => {
    const run = () => configure(asConnector.parse(wrong), {});
    expect(run).toThrow(BillfoldUsageError);
    expect(run).toThrow(/package exports/);
  });
});
