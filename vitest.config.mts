import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

const source = (file: string): string =>
  fileURLToPath(new URL(`src/${file}`, import.meta.url));

// A connector imports core by its package names. In the tests they are core's own source,
// as in tsconfig.json.
export const resolve = {
  alias: [
    { find: /^@billfold\/server$/u, replacement: source('index.ts') },
    {
      find: /^@billfold\/server\/connector$/u,
      replacement: source('connector.ts'),
    },
  ],
};

export default defineConfig({
  resolve,
  test: {
    include: ['test/**/*.test.{ts,mts}'],
    // Live tests call vendor sandboxes. They run only in `npm run test:live`.
    exclude: [...configDefaults.exclude, 'test/live/**'],
    environment: 'node',
    // How long a test takes depends on how busy the machine is. The clock only ends a test that
    // hangs; it never judges speed.
    testTimeout: 60_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'lcov'],
      include: ['src/**', 'connectors/*/src/**'],
      // Every line and branch of core and of each connector is run by a test. Keep it so.
      thresholds: {
        lines: 100,
        branches: 100,
        functions: 100,
        statements: 100,
      },
    },
  },
});
