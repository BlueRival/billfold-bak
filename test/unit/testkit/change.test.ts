import { describe, expect, it } from 'vitest';
import { changesOf } from '../../../src/testkit/contract/change';

describe('the changed values that check 6 tries', () => {
  it('turn a boolean into the other one', () => {
    expect(changesOf(true, undefined)).toEqual([false]);
    expect(changesOf(false, undefined)).toEqual([true]);
  });

  it('add one to a number', () => {
    expect(changesOf(1000, undefined)).toEqual([1001]);
  });

  it('try the other values of a field that has a set of them', () => {
    expect(changesOf('none', ['exclusive', 'none', 'inclusive'])).toEqual([
      'exclusive',
      'inclusive',
    ]);
  });

  it('move the last digit or letter up, then down', () => {
    expect(changesOf('2026-01-05', undefined)).toEqual([
      '2026-01-06',
      '2026-01-04',
    ]);
    expect(changesOf('EUR', undefined)).toEqual(['EUS', 'EUQ']);
    expect(changesOf('ada@example.test', undefined)).toEqual([
      'ada@example.tesu',
      'ada@example.tess',
    ]);
  });

  it('skip what follows the last digit or letter', () => {
    expect(changesOf('8.25 %', undefined)).toEqual(['8.26 %', '8.24 %']);
  });

  it('move only one way at the end of a run', () => {
    expect(changesOf('2026-01-09', undefined)).toEqual(['2026-01-08']);
    expect(changesOf('a', undefined)).toEqual(['b']);
    expect(changesOf('Z', undefined)).toEqual(['Y']);
  });

  it('fall back to steps when the set has only the value itself', () => {
    expect(changesOf('b', ['b'])).toEqual(['c', 'a']);
  });

  it('give nothing for a text without a digit or letter', () => {
    expect(changesOf('-', undefined)).toEqual([]);
    expect(changesOf('', undefined)).toEqual([]);
  });

  it('give nothing for a value with parts', () => {
    expect(changesOf(null, undefined)).toEqual([]);
    expect(changesOf([], undefined)).toEqual([]);
  });
});
