import { assert, double, integer, property } from 'fast-check';
import { describe, expect, it } from 'vitest';
import { retryDelay } from '../../../src/runtime/retry';

const highest = (): number => 0.999999;

describe('retryDelay', () => {
  it.each([
    [1, 500],
    [2, 1000],
    [3, 2000],
  ])('waits up to twice as long after each try: %d, %d ms', (attempt, most) => {
    expect(retryDelay({ attempt, random: highest })).toBe(most);
    expect(retryDelay({ attempt, random: () => 0.5 })).toBe(most / 2);
    expect(retryDelay({ attempt, random: () => 0 })).toBe(0);
  });

  it('stops after the fourth try, whatever the vendor says', () => {
    expect(retryDelay({ attempt: 4, random: highest })).toBeUndefined();
    expect(
      retryDelay({ attempt: 4, afterMs: 10, random: highest }),
    ).toBeUndefined();
  });

  it('waits exactly as long as the vendor says', () => {
    expect(retryDelay({ attempt: 1, afterMs: 7000, random: highest })).toBe(
      7000,
    );
    expect(retryDelay({ attempt: 1, afterMs: 0, random: highest })).toBe(0);
  });

  it('does not wait when the vendor says longer than two minutes', () => {
    expect(retryDelay({ attempt: 1, afterMs: 120000, random: highest })).toBe(
      120000,
    );
    expect(
      retryDelay({ attempt: 1, afterMs: 120001, random: highest }),
    ).toBeUndefined();
  });

  it('never waits longer than 30 seconds by its own choice', async () => {
    await assert(
      property(
        integer({ min: 1, max: 3 }),
        double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
        (attempt, value) => {
          const delay = retryDelay({ attempt, random: () => value });
          return delay !== undefined && delay >= 0 && delay <= 30000;
        },
      ),
    );
  });
});
