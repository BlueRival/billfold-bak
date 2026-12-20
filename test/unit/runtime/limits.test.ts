import { describe, expect, test } from 'vitest';
import type { LimitRule } from '../../../src/model/options';
import { keyLimits, nameApp } from '../../../src/runtime/limits';

const owner = {
  connectorId: 'fake',
  tenant: 'company-1',
  grant: 'grant-1',
  app: 'app-1',
};
const keysOf = (rules: readonly LimitRule[]) =>
  keyLimits(rules, owner).map(limit => limit.key);

describe('the key of a limit', () => {
  test('names what the limit counts', () => {
    expect(
      keysOf([
        { kind: 'concurrency', scope: 'tenant', limit: 1 },
        { kind: 'concurrency', scope: 'grant', limit: 1 },
        { kind: 'rate', scope: 'app', limit: 1, windowMs: 1000 },
      ]),
    ).toStrictEqual([
      'fake:tenant:company-1:concurrency',
      'fake:grant:grant-1:concurrency',
      'fake:app:app-1:rate:1000',
    ]);
  });

  test('differs between two windows, so that each is counted once', () => {
    const rule = { kind: 'rate', scope: 'tenant', limit: 5 } as const;
    const keys = keysOf([
      { ...rule, windowMs: 1000 },
      { ...rule, windowMs: 60_000 },
    ]);
    expect(new Set(keys).size).toBe(2);
  });

  test('is not made for a daily quota, which nothing waits for', () => {
    expect(
      keysOf([{ kind: 'daily_quota', scope: 'app', limit: 5000 }]),
    ).toStrictEqual([]);
  });
});

describe('the name of an app', () => {
  test('follows from its options, in any order, and does not show them', () => {
    const name = nameApp({ clientId: 'one', clientSecret: 'two' });
    expect(nameApp({ clientSecret: 'two', clientId: 'one' })).toBe(name);
    expect(nameApp({ clientId: 'two', clientSecret: 'one' })).not.toBe(name);
    expect(name).not.toContain('two');
  });
});
