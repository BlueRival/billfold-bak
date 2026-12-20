import { describe, expect, it } from 'vitest';
import type { JsonValue } from '../../../src/contract/http';
import {
  FieldCapability,
  ObjectCapabilities,
} from '../../../src/model/operations';
import { findUnsupported } from '../../../src/runtime/enforce';

const field = (change: Partial<FieldCapability> = {}): FieldCapability => ({
  read: true,
  create: 'optional',
  update: 'optional',
  ...change,
});
const NO_WRITE = field({ create: 'unsupported', update: 'unsupported' });

// What a connection can do with a record that has these fields.
const able = (
  fields: Readonly<Record<string, FieldCapability>>,
): ObjectCapabilities => ({
  operations: ['create', 'update'],
  fields,
  createModes: ['posted'],
  modifiedSince: 'none',
  optimisticConcurrency: false,
});

const paths = (
  input: Readonly<Record<string, JsonValue>>,
  fields: Readonly<Record<string, FieldCapability>>,
  write: 'create' | 'update' = 'create',
): readonly string[] =>
  findUnsupported(input, able(fields), write).map(issue => issue.path);

describe('a record to write', () => {
  it('passes when every part of it is in the table', () => {
    const fields = {
      memo: field({ maxLength: 4 }),
      lines: field({ create: 'required' }),
      'lines.amount': field(),
    };
    const input = { memo: 'four', post: true, lines: [{ amount: 1 }] };
    expect(paths(input, fields)).toEqual([]);
  });

  it('may not have a field that is not in the table or cannot be written', () => {
    const fields = { memo: NO_WRITE, lines: field(), 'lines.amount': field() };
    const input = { memo: 'x', lines: [{ amount: 1 }, { amount: 2, tax: 3 }] };
    expect(paths(input, fields)).toEqual(['memo', 'lines.1.tax']);
  });

  it('names a container that cannot be written, and nothing inside it', () => {
    expect(paths({ sales: { price: '1' } }, { sales: NO_WRITE })).toEqual([
      'sales',
    ]);
  });

  it('is checked by the column of the table for the change', () => {
    const fields = { memo: field({ update: 'unsupported' }) };
    expect(paths({ memo: 'x' }, fields, 'create')).toEqual([]);
    expect(paths({ memo: 'x' }, fields, 'update')).toEqual(['memo']);
  });

  it('may leave a list empty that cannot be written, but not clear one', () => {
    const fields = {
      addresses: NO_WRITE,
      lines: field(),
      'lines.tracking': NO_WRITE,
    };
    const input = { addresses: [], lines: [{ tracking: [] }] };
    expect(paths(input, fields, 'create')).toEqual([]);
    expect(paths(input, fields, 'update')).toEqual(['addresses']);
  });

  it('must have the fields that this connection needs', () => {
    const fields = {
      number: field({ create: 'required' }),
      lines: field({ create: 'required' }),
      'lines.accountId': field({ create: 'required' }),
      sales: field(),
      'sales.price': field({ create: 'required' }),
    };
    expect(paths({ lines: [{}] }, fields)).toEqual([
      'number',
      'lines.0.accountId',
    ]);
    expect(paths({ number: '1', lines: [] }, fields)).toEqual(['lines']);
    expect(paths({ lines: [{}] }, fields, 'update')).toEqual([]);
  });

  it('may have only the values and the lengths of the table', () => {
    const fields = {
      type: field({ values: ['bank'] }),
      isVendor: field({ values: ['false'] }),
      kinds: field({ values: ['a', 'b'] }),
      memo: field({ maxLength: 3 }),
    };
    const good = { type: 'bank', isVendor: false, kinds: ['b'], memo: 'abc' };
    expect(paths(good, fields)).toEqual([]);
    const bad = { type: 'x', isVendor: true, kinds: ['a', 'c'], memo: 'abcd' };
    expect(paths(bad, fields)).toEqual(['type', 'isVendor', 'memo', 'kinds.1']);
  });

  it('is put in the books or kept as a draft only as the table says', () => {
    expect(paths({ post: true }, {})).toEqual([]);
    expect(paths({ post: false }, {})).toEqual(['post']);
  });
});

describe('the cases of a table', () => {
  const FIELDS = {
    isVendor: field(),
    accountNumber: field(),
    addresses: field(),
    'addresses.kind': field({ values: ['billing', 'shipping'] }),
  };
  const CASES = [
    { when: { isVendor: false }, fields: { accountNumber: NO_WRITE } },
    {
      when: { isVendor: true },
      fields: { 'addresses.kind': field({ values: ['billing'] }) },
    },
  ];
  const casePaths = (
    input: Readonly<Record<string, JsonValue>>,
    write: 'create' | 'update',
  ) =>
    findUnsupported(input, { ...able(FIELDS), cases: CASES }, write).map(
      issue => issue.path,
    );
  const SHIPPING = [{ kind: 'shipping' }];

  it('narrow the fields of each record that has the values they name', () => {
    expect(
      [
        { isVendor: false, accountNumber: '7', addresses: SHIPPING },
        { isVendor: true, accountNumber: '7', addresses: SHIPPING },
      ].map(input => casePaths(input, 'create')),
    ).toEqual([['accountNumber'], ['addresses.0.kind']]);
  });

  it('leave a change alone that does not name the values', () => {
    expect(casePaths({ accountNumber: '7' }, 'update')).toEqual([]);
    expect(
      casePaths({ isVendor: false, accountNumber: '7' }, 'update'),
    ).toEqual(['accountNumber']);
  });

  it('are a valid part of the capabilities', () => {
    const can = { ...able(FIELDS), cases: CASES };
    expect(ObjectCapabilities.parse(can)).toEqual(can);
  });
});

describe('fields that go together', () => {
  const FIELDS = {
    lines: field(),
    'lines.accountId': field({ excludes: ['lines.quantity', 'lines.price'] }),
    'lines.itemId': field({ needs: ['lines.quantity'] }),
    'lines.quantity': field(),
    'lines.price': field(),
  };
  const linePaths = (
    lines: readonly Readonly<Record<string, JsonValue>>[],
    write: 'create' | 'update' = 'create',
  ) =>
    findUnsupported({ lines }, able(FIELDS), write).map(
      ({ path, message }) => `${path}: ${message}`,
    );

  it('may not be written beside a field that excludes them', () => {
    expect(
      linePaths([
        { accountId: '1' },
        { accountId: '1', quantity: '2', price: '3' },
      ]),
    ).toEqual([
      'lines.1.quantity: This connection cannot write this field together with accountId.',
      'lines.1.price: This connection cannot write this field together with accountId.',
    ]);
  });

  it('must be written beside a field that needs them', () => {
    expect(
      linePaths([{ itemId: '1', quantity: '2' }, { itemId: '1' }]),
    ).toEqual([
      'lines.1.quantity: This connection needs this field together with itemId.',
    ]);
  });

  it('are checked in a change too, apart from what a change leaves out', () => {
    expect(
      linePaths([{ accountId: '1', quantity: '2' }, { itemId: '1' }], 'update'),
    ).toEqual([
      'lines.0.quantity: This connection cannot write this field together with accountId.',
    ]);
  });

  it('say nothing about a field that is not written', () => {
    expect(linePaths([{ quantity: '2', price: '3' }])).toEqual([]);
  });

  it('are a valid part of the capabilities', () => {
    expect(ObjectCapabilities.parse(able(FIELDS))).toEqual(able(FIELDS));
  });
});

describe('lists with a limit, and fields that equal another', () => {
  const FIELDS = {
    amount: field(),
    allocations: field({ maxItems: 1 }),
    'allocations.amount': field({ equals: 'amount' }),
  };
  const one = { amount: 5, allocations: [{ amount: 5 }] };

  it('passes a record inside both', () => {
    expect(paths(one, FIELDS)).toEqual([]);
  });

  it('refuses a list with more entries, at the path of the list', () => {
    const input = { ...one, allocations: [{ amount: 5 }, { amount: 5 }] };
    expect(paths(input, FIELDS)).toEqual(['allocations']);
  });

  it('refuses a value that differs from the field it equals, at its own path', () => {
    const input = { ...one, allocations: [{ amount: 4 }] };
    expect(paths(input, FIELDS)).toEqual(['allocations.0.amount']);
  });

  it('checks both in an update', () => {
    const input = { amount: 5, allocations: [{ amount: 4 }, { amount: 5 }] };
    expect(paths(input, FIELDS, 'update')).toEqual([
      'allocations',
      'allocations.0.amount',
    ]);
  });

  it('leaves the value to the connector when the change does not name the other field', () => {
    expect(paths({ allocations: [{ amount: 4 }] }, FIELDS, 'update')).toEqual(
      [],
    );
  });

  it('are a valid part of the capabilities', () => {
    expect(ObjectCapabilities.parse(able(FIELDS))).toEqual(able(FIELDS));
  });
});
