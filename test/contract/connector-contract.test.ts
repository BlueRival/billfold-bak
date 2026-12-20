import { describe, expect, it } from 'vitest';
import type { Adapter, Connector } from '../../src/contract/connector';
import { CompanyInfo } from '../../src/model/company';
import { ok } from '../../src/model/result';
import { runConnectorContract } from '../../src/testkit/contract/run';
import { fullBooks, smallBooks } from '../fake/connectors';

const FIXTURES = 'test/contract/fixtures/small-books';
const { connector, options } = smallBooks().target;

/** Gives the company whatever the answer says. */
const deaf = (adapter: Adapter): Adapter => ({
  ...adapter,
  company: {
    get: async () =>
      await Promise.resolve(
        ok(
          CompanyInfo.parse({
            tenantId: 'company-1',
            name: 'Corner Shop',
            homeCurrency: 'EUR',
            countryCode: 'IE',
            fiscalYearStartMonth: 1,
            fiscalYearStartDay: 1,
          }),
        ),
      ),
  },
});

/** The connector, with each of its adapters changed. */
const changed = (change: (adapter: Adapter) => Adapter): Connector => ({
  ...connector,
  configure: given => {
    const configured = connector.configure(given);
    if (!configured.ok) {
      return configured;
    }
    const [first, ...rest] = configured.value.adapters;
    return ok({
      ...configured.value,
      adapters: [change(first), ...rest.map(change)],
    });
  },
});

/** Says that a name may have no characters at all, which no capability may say. */
const unfit = (adapter: Adapter): Adapter => {
  const { capabilities } = adapter;
  const { contact } = capabilities.objects;
  return contact === undefined
    ? adapter
    : {
        ...adapter,
        capabilities: {
          ...capabilities,
          objects: {
            ...capabilities.objects,
            contact: {
              ...contact,
              fields: {
                name: {
                  read: true,
                  create: 'optional',
                  update: 'optional',
                  maxLength: 0,
                },
              },
            },
          },
        },
      };
};

describe('the connector contract suite', () => {
  it('finds no fault in a connector that keeps the contract', async () => {
    const faults = await runConnectorContract({
      module: { smallBooks: connector },
      options,
      fixtures: FIXTURES,
    });
    expect(faults).toEqual([]);
  });

  it('calls every operation that a fixture can name', async () => {
    const full = fullBooks().target;
    const faults = await runConnectorContract({
      module: { fullBooks: full.connector },
      options: full.options,
      fixtures: 'test/contract/fixtures/full-books',
    });
    expect(faults).toEqual([]);
  });
});

describe('the connector contract suite on faults', () => {
  it('gives each answer that does not map as the fixture says', async () => {
    const faults = await runConnectorContract({
      module: { deafBooks: changed(deaf) },
      options,
      fixtures: 'test/contract/fixtures/broken',
    });
    expect(faults).toEqual([
      {
        path: 'fixtures/v1/company/deaf.json',
        message: 'It must give an error, and it gives a value.',
      },
      {
        path: 'fixtures/v1/contact/invalid.json',
        message: 'It must give a value, and it gives response_invalid.',
      },
      {
        path: 'fixtures/v1/contact/wrong-code.json',
        message:
          'It must give conflict (retryable false), and it gives not_found (retryable false).',
      },
      { path: 'fixtures/v9', message: 'No adapter has this id.' },
    ]);
  });

  it('gives each case as a fault when connect fails', async () => {
    const faults = await runConnectorContract({
      module: { unfitBooks: changed(unfit) },
      options,
      fixtures: 'test/contract/fixtures/broken',
    });
    expect(faults).toContainEqual({
      path: 'fixtures/v1/contact/wrong-code.json',
      message: 'connect gives response_invalid.',
    });
  });

  it('stops at a package with no connector', async () => {
    const faults = await runConnectorContract({
      module: {},
      options,
      fixtures: FIXTURES,
    });
    expect(faults).toEqual([
      { path: 'module', message: 'The package exports no connector.' },
    ]);
  });

  it('runs no case when configure refuses the options', async () => {
    const faults = await runConnectorContract({
      module: { smallBooks: connector },
      options: {},
      fixtures: FIXTURES,
    });
    expect(faults.map(({ path }) => path)).not.toContain(
      'fixtures/v1/contact/ada.json',
    );
    expect(faults.length).toBeGreaterThan(0);
  });
});
