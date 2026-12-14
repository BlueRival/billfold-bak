import { beforeAll, expect, test } from 'vitest';
import { fullBooks, smallBooks } from '../fake/connectors';
import { faultsOf, map, records, warmUp } from '../fake/breaks';

beforeAll(warmUp);

test.each([
  ['very little', smallBooks],
  ['everything', fullBooks],
])('a connector that can do %s has no faults', async (_, make) => {
  expect(await faultsOf(make)).toEqual([]);
});

const general = <T extends { appliesTo?: readonly string[] }>({
  appliesTo: _appliesTo,
  ...rate
}: T) => rate;

test('tax rates that do not say what they are for are used for both', async () => {
  const faults = await faultsOf(fullBooks, ({ taxRates }) => ({
    taxRates: records(taxRates, {
      all: async function* all(query) {
        for await (const rate of taxRates.all(query)) {
          yield map(rate, general);
        }
      },
      get: async id => map(await taxRates.get(id), general),
    }),
  }));
  expect(faults).toEqual([]);
});
