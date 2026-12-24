import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
  lockWithVersion,
  manifestWithVersion,
} from '../../../bin/release/package-files.mts';
import { CORE, POINTER, connector } from '../../../bin/release/packages.mts';

function json(value: Readonly<object>): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

const LOCK = json({
  name: 'sample',
  version: '1.2.3',
  lockfileVersion: 3,
  packages: {
    '': { name: 'sample', version: '1.2.3', workspaces: ['connectors/*'] },
    'connectors/qb': { name: '@sample/qb', version: '0.4.0' },
    'node_modules/@sample/qb': { resolved: 'connectors/qb', link: true },
  },
});

describe('manifestWithVersion', () => {
  it('changes the version and keeps every other field where it was', () => {
    const before = json({ name: 'sample', version: '1.2.3', private: true });

    assert.equal(
      manifestWithVersion(before, '1.3.0'),
      json({ name: 'sample', version: '1.3.0', private: true }),
    );
  });

  it('refuses a manifest without a version', () => {
    assert.throws(
      () => manifestWithVersion(json({ name: 'sample' }), '1.3.0'),
      /package\.json is not valid/u,
    );
  });
});

describe('lockWithVersion', () => {
  it('changes the version of core at the top and in its entry', () => {
    const after = lockWithVersion(LOCK, CORE, '1.3.0');

    assert.equal(
      after,
      LOCK.replace('"version": "1.2.3"', '"version": "1.3.0"').replace(
        '"version": "1.2.3"',
        '"version": "1.3.0"',
      ),
    );
  });

  it('changes only the entry of a connector', () => {
    const after = lockWithVersion(LOCK, connector('qb'), '0.5.0');

    assert.equal(
      after,
      LOCK.replace('"version": "0.4.0"', '"version": "0.5.0"'),
    );
  });

  it('refuses a lock without an entry for the package, and says what to run', () => {
    assert.throws(
      () => lockWithVersion(LOCK, connector('xero'), '0.1.0'),
      /package-lock\.json has no entry for connectors\/xero\. Run npm install/u,
    );
  });

  it('leaves the lock as it is for billfold, which the lock does not hold', () => {
    assert.equal(lockWithVersion(LOCK, POINTER, '0.0.3'), LOCK);
  });
});
