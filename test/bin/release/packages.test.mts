import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
  CORE,
  POINTER,
  connector,
  packageOfPath,
  packageOfTag,
  packagesOfPaths,
  tagOf,
} from '../../../bin/release/packages.mts';

const QUICKBOOKS = connector('quickbooks');

describe('packageOfPath', () => {
  it.each([
    ['connectors/quickbooks/src/index.ts', QUICKBOOKS],
    ['test/connectors/quickbooks/aging.test.ts', QUICKBOOKS],
    ['test/live/quickbooks/reports.test.ts', QUICKBOOKS],
    ['pointer/lib/index.js', POINTER],
    ['src/index.ts', CORE],
    ['test/live/record.ts', CORE],
    ['connectors/README.md', CORE],
    ['package-lock.json', CORE],
  ])('puts %s in its package', (path, expected) => {
    assert.deepEqual(packageOfPath(path), expected);
  });
});

describe('packagesOfPaths', () => {
  it('names each package once, core and billfold first, then the connectors by id', () => {
    const paths = [
      'connectors/xero/src/a.ts',
      'pointer/package.json',
      'src/a.ts',
      'connectors/quickbooks/src/a.ts',
      'test/connectors/xero/a.test.ts',
      'src/b.ts',
    ];

    assert.deepEqual(packagesOfPaths(paths), [
      CORE,
      POINTER,
      QUICKBOOKS,
      connector('xero'),
    ]);
  });

  it('names no package for no paths', () => {
    assert.deepEqual(packagesOfPaths([]), []);
  });
});

describe('tagOf and packageOfTag', () => {
  it.each([
    ['v1.2.3', CORE],
    ['billfold-v0.0.2', POINTER],
    ['quickbooks-v0.0.2', QUICKBOOKS],
    ['quickbooks-desktop-v10.0.0', connector('quickbooks-desktop')],
  ])(
    'reads %s back as the package and version it was made from',
    (tag, pkg) => {
      const read = packageOfTag(tag);

      assert.deepEqual(read.package, pkg);
      assert.equal(tagOf(pkg, read.version), tag);
    },
  );

  it.each(['1.2.3', 'v1.2', 'v1.2.3-rc.1', 'Quickbooks-v1.0.0', '-v1.0.0'])(
    'refuses %s, which is no release tag',
    tag => {
      assert.throws(() => packageOfTag(tag), /is not a release tag/u);
    },
  );
});
