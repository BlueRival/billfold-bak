// Loads the built package by its name, with import and with require, and checks that import gives
// everything that require does, and the same copy of it. `npm run typecheck:package` runs it after the build.

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as imported from 'billfold';

const required = createRequire(import.meta.url)('billfold');

const names = Object.keys(required);
assert.notEqual(names.length, 0, 'the package exports nothing');
const given = new Map(Object.entries(imported));
for (const name of names) {
  assert.equal(given.get(name), required[name], `${name} is not the same`);
}
