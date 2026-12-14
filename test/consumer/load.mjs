// Loads each entry point of the built package by its name, with import and with require, and checks
// that import gives everything that require does, and the same copy of it.
// `npm run typecheck:package` runs it after the build.

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { exports: entries } = require('billfold/package.json');

for (const entry of Object.keys(entries)) {
  if (entry === './package.json') {
    continue;
  }
  const name = entry.replace('.', 'billfold');
  const required = require(name);
  const imported = new Map(Object.entries(await import(name)));
  const names = Object.keys(required);
  assert.notEqual(names.length, 0, `${name} exports nothing`);
  for (const one of names) {
    assert.equal(imported.get(one), required[one], `${name}: ${one} differs`);
  }
}
