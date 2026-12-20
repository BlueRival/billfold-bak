import { describe, expect, it, vi } from 'vitest';
import { resolveServices } from '../../../src/runtime/services';
import { FakeClock } from '../../../src/testkit/clock';
import { mockFetch } from '../../../src/testkit/fetch';
import { mockLogger } from '../../../src/testkit/logger';

describe('the services of a call', () => {
  it('are those of the host', () => {
    const given = {
      fetch: mockFetch(() => 'silence').fetch,
      clock: new FakeClock(),
      logger: mockLogger(),
      onRequest: () => undefined,
    };
    expect(resolveServices(given)).toMatchObject(given);
  });

  it('are those of the platform when the host gives none', async () => {
    vi.useFakeTimers({ now: 5000 });
    try {
      const { fetch, clock, logger, onRequest, random } = resolveServices({});
      expect(fetch).toBe(globalThis.fetch);
      expect(clock.now()).toBe(5000);
      logger.debug('quiet', {});
      await onRequest({
        operation: 'a',
        outcome: 'ok',
        attempt: 1,
        durationMs: 1,
      });
      const number = random();
      expect(number >= 0 && number < 1).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the clock of the system', () => {
  it('wakes when the time is over', async () => {
    vi.useFakeTimers();
    try {
      const { clock } = resolveServices({});
      const start = clock.now();
      const slept = clock.sleep(1000, new AbortController().signal);
      await vi.advanceTimersByTimeAsync(1000);
      await slept;
      expect(clock.now() - start).toBe(1000);
    } finally {
      vi.useRealTimers();
    }
  });

  it('wakes when the signal aborts, and leaves no timer', async () => {
    vi.useFakeTimers();
    try {
      const { clock } = resolveServices({});
      const stop = new AbortController();
      const slept = clock.sleep(1000, stop.signal);
      expect(vi.getTimerCount()).toBe(1);
      stop.abort();
      await slept;
      expect(vi.getTimerCount()).toBe(0);
      await clock.sleep(1000, stop.signal);
    } finally {
      vi.useRealTimers();
    }
  });
});
