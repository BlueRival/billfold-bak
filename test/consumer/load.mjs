// Loads each entry point of the built packages named on the command line, by name, with import and
// with require, and checks that import gives everything that require does, and the same copy of it.
// `npm run typecheck:package` runs it after the build for core; bin/pack-test.mts runs it for core
// and each connector where their packed files are installed.

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const packages = process.argv.slice(2);
assert.notEqual(packages.length, 0, 'name at least one package to load');

for (const pkg of packages) {
  const { exports: entries } = require(`${pkg}/package.json`);
  for (const entry of Object.keys(entries)) {
    if (entry === './package.json') {
      continue;
    }
    const name = entry.replace('.', pkg);
    const required = require(name);
    const imported = new Map(Object.entries(await import(name)));
    const names = Object.keys(required);
    assert.notEqual(names.length, 0, `${name} exports nothing`);
    for (const one of names) {
      assert.equal(imported.get(one), required[one], `${name}: ${one} differs`);
    }
  }
}
