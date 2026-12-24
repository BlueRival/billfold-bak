import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'vitest';
import { git } from '../../../bin/release/git.mts';
import { releaseTags } from '../../../bin/release/tags.mts';
import {
  addConnector,
  commitAll,
  makeRepo,
  removeRepo,
  write,
} from './repo.mts';

// Writes a package.json with the given name and version.
function setVersion(
  repo: string,
  file: string,
  manifest: Readonly<{ name: string; version: string }>,
): void {
  write(repo, file, `${JSON.stringify(manifest, null, 2)}\n`);
}

const CORE_FILE = 'package.json';
const QB_FILE = 'connectors/qb/package.json';

// Merges the branch change into main with a merge commit, as the release queue does.
function merge(repo: string): void {
  git(repo, ['checkout', '-q', 'main']);
  git(repo, ['merge', '-q', '--no-ff', '--no-edit', 'change'], {
    GIT_COMMITTER_NAME: 'A',
    GIT_COMMITTER_EMAIL: 'a@example.com',
    GIT_AUTHOR_NAME: 'A',
    GIT_AUTHOR_EMAIL: 'a@example.com',
  });
}

describe('releaseTags', () => {
  let repo = '';

  beforeEach(() => {
    repo = makeRepo('1.2.3');
    addConnector(repo, 'qb', '0.4.0');
    commitAll(repo, 'Add qb');
    git(repo, ['checkout', '-q', '-b', 'change']);
  });

  afterEach(() => {
    removeRepo(repo);
  });

  it('names core when a merge raises its version', () => {
    setVersion(repo, CORE_FILE, { name: 'sample', version: '1.3.0' });
    commitAll(repo, 'Set version: v1.3.0');
    merge(repo);

    assert.deepEqual(releaseTags(repo, 'HEAD'), ['v1.3.0']);
  });

  it('names core and each connector the merge raises, core first', () => {
    setVersion(repo, CORE_FILE, { name: 'sample', version: '1.2.4' });
    setVersion(repo, QB_FILE, { name: '@sample/qb', version: '0.4.1' });
    commitAll(repo, 'Set version: v1.2.4, qb-v0.4.1');
    merge(repo);

    assert.deepEqual(releaseTags(repo, 'HEAD'), ['v1.2.4', 'qb-v0.4.1']);
  });

  it('names a connector the merge adds', () => {
    addConnector(repo, 'xero', '0.1.0');
    commitAll(repo, 'Add xero');
    merge(repo);

    assert.deepEqual(releaseTags(repo, 'HEAD'), ['xero-v0.1.0']);
  });

  it('names billfold, which only points to core, before the connectors', () => {
    write(repo, 'pointer/package.json', '{ "version": "0.0.2" }\n');
    addConnector(repo, 'xero', '0.1.0');
    commitAll(repo, 'Add billfold and xero');
    merge(repo);

    assert.deepEqual(releaseTags(repo, 'HEAD'), [
      'billfold-v0.0.2',
      'xero-v0.1.0',
    ]);
  });

  it('names nothing for a merge that raises no version', () => {
    write(repo, 'README.md', 'a\n');
    commitAll(repo, 'Readme');
    merge(repo);

    assert.deepEqual(releaseTags(repo, 'HEAD'), []);
  });

  it('names nothing for the first commit, which has no parent to compare with', () => {
    assert.deepEqual(releaseTags(repo, 'main~1'), []);
  });

  it('leaves out a folder under connectors that holds no package', () => {
    write(repo, 'connectors/README.md', 'a\n');
    write(repo, 'connectors/notes/a.md', 'a\n');
    commitAll(repo, 'Notes');
    merge(repo);

    assert.deepEqual(releaseTags(repo, 'HEAD'), []);
  });
});

describe('releaseTags in a repository without connectors', () => {
  it('names core when a commit raises its version', () => {
    const repo = makeRepo('1.2.3');
    setVersion(repo, CORE_FILE, { name: 'sample', version: '2.0.0' });
    commitAll(repo, 'Set version: v2.0.0');

    assert.deepEqual(releaseTags(repo, 'HEAD'), ['v2.0.0']);
    removeRepo(repo);
  });
});
