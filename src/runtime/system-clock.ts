import type { Clock } from '../contract/clock';

/** The clock of the machine. */
export const SYSTEM_CLOCK: Clock = {
  now: () => new Date().getTime(),
  sleep: async (ms, signal) => {
    if (signal.aborted) {
      return;
    }
    await new Promise<void>(resolve => {
      const wake = (): void => {
        clearTimeout(timer);
        signal.removeEventListener('abort', wake);
        resolve();
      };
      const timer = setTimeout(wake, ms);
      signal.addEventListener('abort', wake);
    });
  },
};
