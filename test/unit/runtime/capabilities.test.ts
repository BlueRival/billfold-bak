import { describe, expect, it } from 'vitest';
import type { Adapter } from '../../../src/contract/connector';
import { AdapterId } from '../../../src/model/credentials';
import { createError } from '../../../src/model/errors';
import { err, ok } from '../../../src/model/result';
import { allowedOf, capabilitiesOf } from '../../../src/runtime/capabilities';

const refuse = async () =>
  await Promise.resolve(err(createError('unavailable')));
const TABLE = {
  fields: {},
  createModes: [],
  modifiedSince: 'none',
  optimisticConcurrency: false,
} as const;

const aging = async () => await Promise.resolve(ok({ contacts: [] }));

// An adapter that has these handlers, and a table for five types of records.
const adapter = (change: Partial<Adapter> = {}): Adapter => ({
  id: AdapterId.parse('v1'),
  capabilities: {
    contactRoles: 'combined',
    currencies: 'any',
    objects: {
      account: TABLE,
      invoice: TABLE,
      payment: TABLE,
      ledger_line: TABLE,
    },
    reports: {},
  },
  limits: [],
  classify: () => ({ kind: 'ok' }),
  company: { get: refuse },
  objects: {
    account: { list: refuse },
    invoice: {
      list: refuse,
      get: refuse,
      create: refuse,
      update: refuse,
      void: refuse,
      delete: refuse,
      listDeleted: refuse,
    },
  },
  ...change,
});

describe('what an adapter can do', () => {
  it('follows from the handlers it has', () => {
    const { objects, ...rest } = capabilitiesOf(adapter());
    expect(rest).toEqual({
      contactRoles: 'combined',
      currencies: 'any',
      reports: {},
    });
    expect(objects).toEqual({
      account: { ...TABLE, operations: ['list'] },
      invoice: {
        ...TABLE,
        operations: [
          'list',
          'get',
          'create',
          'update',
          'void',
          'delete',
          'list_deleted',
        ],
      },
    });
  });

  it('makes an aged report for any day only when the vendor computes it', () => {
    const accrual = { basis: ['accrual'] } as const;
    const listed = {
      ...adapter().capabilities,
      reports: {
        trial_balance: accrual,
        aged_receivables: accrual,
        aged_payables: accrual,
      },
    };
    const { reports } = capabilitiesOf(
      adapter({ capabilities: listed, reports: { aged_payables: aging } }),
    );
    expect(reports).toEqual({
      trial_balance: { basis: ['accrual'], anyDay: true },
      aged_receivables: { basis: ['accrual'], anyDay: false },
      aged_payables: { basis: ['accrual'], anyDay: true },
    });
  });

  it('includes the ledger lines when there is a ledger', () => {
    const { objects } = capabilitiesOf(adapter({ ledger: { list: refuse } }));
    expect(objects.ledger_line?.operations).toEqual(['list']);
  });
});

describe('what a connection may do', () => {
  it('is only reading when the user allowed only that', () => {
    const { objects } = allowedOf(capabilitiesOf(adapter()), {
      adapter: adapter(),
      access: 'read',
    });
    expect(objects.invoice?.operations).toEqual([
      'list',
      'get',
      'list_deleted',
    ]);
  });

  it('is what the inspection found, and never more than the handlers', () => {
    const can = capabilitiesOf(adapter());
    const found = {
      ...can,
      objects: {
        account: { ...TABLE, operations: ['list', 'create'] },
        invoice: { ...TABLE, operations: ['get'] },
      },
    } as const;
    const { objects } = allowedOf(found, {
      adapter: adapter(),
      access: 'read_write',
    });
    expect(objects).toEqual({
      account: { ...TABLE, operations: ['list'] },
      invoice: { ...TABLE, operations: ['get'] },
    });
  });
});
