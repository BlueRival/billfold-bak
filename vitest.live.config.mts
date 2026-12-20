import { defineConfig } from 'vitest/config';
import { resolve } from './vitest.config.mts';

// Live tests call a vendor's sandbox over the network, so they are slow and need credentials.
// They are never part of `npm test` or CI. See the README of each connector for its variables.
export default defineConfig({
  resolve,
  test: {
    include: ['test/live/**/*.test.ts'],
    environment: 'node',
    // One run of the client suite makes hundreds of calls to the sandbox.
    testTimeout: 900_000,
    // Each connector's tests share one sandbox company, so they run one file at a time.
    fileParallelism: false,
  },
});
