import { describe, expect, it } from 'vitest';
import type { FieldCapability } from '../../../src/model/operations';
import {
  change,
  findDifferences,
  keep,
  toFields,
} from '../../../src/testkit/client/record';
import type { Table } from '../../../src/testkit/client/record';

const YES = { read: true, create: 'optional', update: 'optional' } as const;
const NO = { ...YES, create: 'unsupported', update: 'unsupported' } as const;

const table = (fields: Readonly<Record<string, FieldCapability>>): Table => ({
  fields,
  createModes: ['posted'],
});

describe('a record of the client suite', () => {
  it('leaves out what is undefined, at any depth', () => {
    expect(toFields({ a: undefined, b: [{ c: undefined, d: 1 }] })).toEqual({
      b: [{ d: 1 }],
    });
  });

  it('changes the innermost values first, and takes values out', () => {
    const record = { a: [{ b: 1, c: null }, { b: 2 }], d: { e: 'x' } };
    const changed = change(record, ({ value, field }) => {
      if (field === 'a.c') {
        return undefined;
      }
      return typeof value === 'number' ? value * 10 : value;
    });
    expect(changed).toEqual({ a: [{ b: 10 }, { b: 20 }], d: { e: 'x' } });
  });

  it('keeps what the table can write', () => {
    const record = {
      name: 'Billfold test 1-2',
      memo: 'x',
      post: true,
      tags: ['a'],
      lines: [{ amount: 1, other: 2, tracking: [{ id: '1' }] }],
    };
    const can = table({
      name: { ...YES, maxLength: 3 },
      memo: NO,
      tags: NO,
      lines: YES,
      'lines.amount': YES,
    });
    const lines = [{ amount: 1, tracking: [] }];
    expect(keep(record, can, 'create')).toEqual({
      name: '1-2',
      post: true,
      tags: [],
      lines,
    });
    expect(keep(record, can, 'update')).toEqual({ name: '1-2', lines });
  });

  it('leaves out a field that a field beside it excludes', () => {
    const can = table({
      name: { ...YES, excludes: ['memo'] },
      memo: YES,
      lines: YES,
      'lines.accountId': { ...YES, excludes: ['lines.quantity'] },
      'lines.itemId': YES,
      'lines.quantity': YES,
    });
    const record = {
      name: 'a',
      memo: 'b',
      lines: [
        { accountId: '1', quantity: '2' },
        { itemId: '1', quantity: '2' },
      ],
    };
    expect(keep(record, can, 'create')).toEqual({
      name: 'a',
      lines: [{ accountId: '1' }, { itemId: '1', quantity: '2' }],
    });
  });

  it('keeps as many entries as a list holds, and the value a field must equal', () => {
    const record = { amount: 5, allocations: [{ amount: 3 }, { amount: 2 }] };
    const can = table({
      amount: YES,
      allocations: { ...YES, maxItems: 1 },
      'allocations.amount': { ...YES, equals: 'amount' },
    });
    expect(keep(record, can, 'create')).toEqual({
      amount: 5,
      allocations: [{ amount: 5 }],
    });
  });

  it('finds what reads back as something else', () => {
    const can = table({
      name: YES,
      rate: YES,
      secret: { ...YES, read: false },
      side: YES,
      'side.price': YES,
      lines: YES,
      'lines.amount': YES,
    });
    const written = {
      name: 'a',
      rate: '10',
      secret: 'b',
      side: { price: '1.50' },
      lines: [{ amount: 1 }],
      post: true,
    };
    const read = {
      name: 'a',
      rate: '10.00',
      side: { price: '1.5' },
      lines: [{ amount: 1, id: '7' }],
      id: '3',
    };
    expect(findDifferences(written, read, can)).toEqual([]);
    const wrong = { name: 'c', rate: '100', lines: [{ amount: 1 }, {}] };
    expect(findDifferences(written, wrong, can)).toEqual([
      { path: 'name', message: expectedOf('"a"', '"c"') },
      { path: 'rate', message: expectedOf('"10"', '"100"') },
      { path: 'side', message: expectedOf('{"price":"1.50"}', 'nothing') },
      {
        path: 'lines',
        message: expectedOf('[{"amount":1}]', '[{"amount":1},{}]'),
      },
      { path: 'side.price', message: expectedOf('"1.50"', 'nothing') },
    ]);
  });
});

function expectedOf(written: string, read: string): string {
  return `It was written as ${written} and reads back as ${read}.`;
}
