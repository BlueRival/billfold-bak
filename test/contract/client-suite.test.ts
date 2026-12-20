import { beforeAll, expect, test } from 'vitest';
import { fullBooks, smallBooks } from '../fake/connectors';
import { faultsOf, map, records, warmUp } from '../fake/breaks';
import { createError } from '../../src/model/errors';
import { err } from '../../src/model/result';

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

// Many systems let only some accounts have sub-accounts, and a client cannot tell which.
test('accounts are put only under an account that the suite made', async () => {
  const made = new Set<string>();
  const parents: string[] = [];
  const faults = await faultsOf(fullBooks, ({ accounts }) => ({
    accounts: records(accounts, {
      create: async input => {
        const parent = input.parentId;
        if (parent !== undefined && !made.has(parent)) {
          return err(createError('rejected'));
        }
        parents.push(...(parent === undefined ? [] : [parent]));
        const answer = await accounts.create(input);
        made.add(answer.ok ? answer.value.id : '');
        return answer;
      },
    }),
  }));
  expect([faults, parents.length > 0]).toEqual([[], true]);
});
