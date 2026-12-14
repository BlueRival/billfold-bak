import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../../src/testkit/clock';

const never = new AbortController().signal;

describe('FakeClock', () => {
  it('wakes sleepers in the order of their times, not of their calls', async () => {
    const clock = new FakeClock();
    const start = clock.now();
    const woken: string[] = [];
    const sleep = async (name: string, ms: number): Promise<void> => {
      await clock.sleep(ms, never);
      woken.push(`${name} at ${String(clock.now() - start)}`);
    };
    await clock.run(
      Promise.all([sleep('late', 900), sleep('early', 100), sleep('mid', 500)]),
    );
    expect(woken).toEqual(['early at 100', 'mid at 500', 'late at 900']);
  });

  it('wakes a sleeper when its signal aborts, and does not move the time', async () => {
    const clock = new FakeClock();
    const start = clock.now();
    const stop = new AbortController();
    const asleep = clock.sleep(1000, stop.signal);
    stop.abort();
    await asleep;
    await clock.sleep(1000, stop.signal);
    expect(clock.now()).toBe(start);
  });

  it('advances only to the time it was told', async () => {
    const clock = new FakeClock();
    const start = clock.now();
    const woken: number[] = [];
    const sleeps = [10, 30].map(async ms => {
      await clock.sleep(ms, never);
      woken.push(ms);
    });
    await clock.advance(29);
    expect(woken).toEqual([10]);
    expect(clock.now() - start).toBe(29);
    await clock.advance(1);
    expect(woken).toEqual([10, 30]);
    await Promise.all(sleeps);
  });

  it('hands on the failure of the work', async () => {
    const clock = new FakeClock();
    const work = async (): Promise<void> => {
      await clock.sleep(5, never);
      throw new Error('broken');
    };
    await expect(clock.run(work())).rejects.toThrow('broken');
  });

  it('says so when the work can never end', async () => {
    const stuck = new Promise<void>(() => undefined);
    await expect(new FakeClock().run(stuck)).rejects.toThrow('never happens');
  });
});
