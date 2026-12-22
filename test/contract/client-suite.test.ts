import { beforeAll, expect, test } from 'vitest';
import {
  allocatedPayments,
  fullBooks,
  rolesFromDocuments,
  smallBooks,
} from '../fake/connectors';
import { faultsOf, map, records, warmUp } from '../fake/breaks';
import { createError } from '../../src/model/errors';
import { err } from '../../src/model/result';
import { runClientSuite } from '../../src/testkit/client/suite';

beforeAll(warmUp);

test.each([
  ['very little', smallBooks],
  ['everything', fullBooks],
  ['everything but give a contact a role', rolesFromDocuments],
  ['everything but take a payment that pays nothing', allocatedPayments],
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

test('a run leaves nothing that it made in use', async () => {
  const { clock, host, server } = fullBooks();
  const open = async () => await host.open();
  const issues = await clock.run(runClientSuite({ open }));
  const left = server.books.all
    .filter(
      ({ fields: { name } }) =>
        typeof name === 'string' && name.startsWith('Billfold test'),
    )
    .map(({ type, state }) => `${type} ${state}`);
  expect([issues, left.length > 0]).toEqual([[], true]);
  expect(new Set(left)).toEqual(
    new Set(['account archived', 'contact archived', 'item archived']),
  );
});

// A run archives what it made, and a system refuses a name that an archived record still holds.
test('a second run finds nothing wrong where the first found nothing', async () => {
  const { clock, host } = fullBooks();
  const open = async () => await host.open();
  await clock.run(runClientSuite({ open }));
  expect(await clock.run(runClientSuite({ open }))).toEqual([]);
});
