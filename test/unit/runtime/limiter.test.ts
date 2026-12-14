import { describe, expect, it } from 'vitest';
import type { Limit } from '../../../src/contract/limiter';
import {
  createLimiter,
  createMemoryLimiter,
} from '../../../src/runtime/limiter';
import { FakeClock } from '../../../src/testkit/clock';

const never = new AbortController().signal;

const rate = (limit: number, windowMs: number, key = 'a'): Limit => ({
  key,
  rule: { kind: 'rate', scope: 'tenant', limit, windowMs },
});
const concurrency = (limit: number, key = 'b'): Limit => ({
  key,
  rule: { kind: 'concurrency', scope: 'tenant', limit },
});

// Asks for a place, and writes down when it came.
function setup() {
  const clock = new FakeClock();
  const start = clock.now();
  const limiter = createMemoryLimiter(clock);
  const log: string[] = [];
  const take = async (
    name: string,
    limits: readonly Limit[],
    signal = never,
  ): Promise<() => void> => {
    const release = await limiter.acquire(limits, signal);
    log.push(`${name}@${String(clock.now() - start)}`);
    return release;
  };
  return { clock, log, take };
}

describe('the limiter in memory', () => {
  it('lets no window hold more than the limit', async () => {
    const { clock, log, take } = setup();
    const limits = [rate(2, 1000)];
    await take('1', limits);
    await clock.advance(400);
    await take('2', limits);
    await clock.run(
      Promise.all(['3', '4', '5'].map(async n => await take(n, limits))),
    );
    // The third waits for the first to leave the window, not for a new window to start.
    expect(log).toEqual(['1@0', '2@400', '3@1000', '4@1400', '5@2000']);
  });

  it('lets in as many at once as the limit, and the next when one is done', async () => {
    const { clock, log, take } = setup();
    const limits = [concurrency(2)];
    const first = await take('1', limits);
    await take('2', limits);
    const third = take('3', limits);
    await clock.advance(5000);
    expect(log).toEqual(['1@0', '2@0']);
    first();
    await third;
    expect(log).toEqual(['1@0', '2@0', '3@5000']);
  });

  it('counts a release only once', async () => {
    const { clock, log, take } = setup();
    const limits = [concurrency(1)];
    const first = await take('1', limits);
    first();
    first();
    await take('2', limits);
    void take('3', limits);
    await clock.advance(1);
    expect(log).toEqual(['1@0', '2@0']);
  });

  it('keeps to every rule at once, and counts nothing until all of them fit', async () => {
    const { clock, log, take } = setup();
    const slow = rate(1, 3000, 'slow');
    const fast = rate(1, 1000, 'fast');
    await take('1', [slow]);
    const both = take('2', [slow, fast]);
    // While the second waits for the slow rule, it has not used the fast one, but it is in line.
    await clock.run(both);
    expect(log).toEqual(['1@0', '2@3000']);
  });

  it('keeps the order of those who wait for the same limit', async () => {
    const { clock, log, take } = setup();
    const a = rate(1, 1000);
    const one = concurrency(1);
    const first = await take('1', [one]);
    const second = take('2', [one, a]);
    const third = take('3', [a]);
    await clock.advance(10);
    expect(log).toEqual(['1@0']);
    first();
    await clock.run(Promise.all([second, third]));
    expect(log).toEqual(['1@0', '2@10', '3@1010']);
  });

  it('does not let one key hold up another', async () => {
    const { log, take } = setup();
    await take('1', [rate(1, 1000, 'x')]);
    void take('2', [rate(1, 1000, 'x')]);
    await take('3', [rate(1, 1000, 'y')]);
    expect(log).toEqual(['1@0', '3@0']);
  });

  it('lets go of one whose signal aborts, and lets in the one behind it', async () => {
    const { clock, log, take } = setup();
    const one = concurrency(1);
    const first = await take('1', [one]);
    const stop = new AbortController();
    const second = take('2', [one], stop.signal);
    const refused = expect(second).rejects.toThrow('no more');
    const third = take('3', [one]);
    stop.abort(new Error('no more'));
    await refused;
    first();
    await third;
    await clock.advance(0);
    expect(log).toEqual(['1@0', '3@0']);
  });

  it('refuses a signal that has aborted already, and counts nothing', async () => {
    const { take } = setup();
    const gone = AbortSignal.abort(new Error('too late'));
    await expect(take('1', [concurrency(1)], gone)).rejects.toThrow('too late');
    await take('2', [concurrency(1)]);
  });

  it('lets in anyone when there are no limits', async () => {
    const { log, take } = setup();
    await take('1', []);
    expect(log).toEqual(['1@0']);
  });

  it('is what a host gets to share between handles', async () => {
    const limiter = createLimiter();
    const limits = [concurrency(1)];
    const release = await limiter.acquire(limits, never);
    const stop = AbortSignal.abort();
    await expect(limiter.acquire(limits, stop)).rejects.toThrow();
    release();
    expect(await limiter.acquire(limits, never)).toBeTypeOf('function');
  });
});
