// Each script, run the way a workflow runs it: as a command of its own, with its input in
// the environment and on the command line. The rules themselves are tested where they are
// written. These tests cover what only a real run shows: that Node.js loads the script, that
// it reads its input, and what it prints and exits with.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, it } from 'vitest';
import { git, type GitEnvironment } from '../../../bin/release/git.mts';
import { commitAll, makeRepo, removeRepo, write } from './repo.mts';

const SCRIPTS = fileURLToPath(
  new URL('../../../bin/release/', import.meta.url),
);

// What a command left behind.
interface Ran {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

// Where a command runs, and with which environment variables.
interface Place {
  readonly cwd: string;
  readonly environment: GitEnvironment;
}

// The command gets only the variables named here, and the search path, so that a variable
// of the machine the tests run on cannot change what it does.
function run(script: string, args: readonly string[], place: Place): Ran {
  const ran = spawnSync(process.execPath, [`${SCRIPTS}${script}`, ...args], {
    cwd: place.cwd,
    env: { PATH: process.env['PATH'], ...place.environment },
    encoding: 'utf8',
  });
  return { status: ran.status, stdout: ran.stdout, stderr: ran.stderr };
}

// A script that does not read a repository runs here.
const ANYWHERE = SCRIPTS;

describe('a release script that reads no repository, run as a command', () => {
  it('admission prints the admin who approved the head commit', () => {
    const head = 'a'.repeat(40);
    const ran = run('admission.mts', [], {
      cwd: ANYWHERE,
      environment: {
        HEAD: head,
        BOT_NAME: 'bluerival-release-bot[bot]',
        APPROVALS: JSON.stringify([
          { login: 'wes', role: 'write', commit: head },
          { login: 'ada', role: 'admin', commit: head },
        ]),
      },
    });

    assert.deepEqual(ran, { status: 0, stdout: 'ada\n', stderr: '' });
  });

  it('admission prints nothing when only the write role approved', () => {
    const head = 'a'.repeat(40);
    const ran = run('admission.mts', [], {
      cwd: ANYWHERE,
      environment: {
        HEAD: head,
        BOT_NAME: 'bluerival-release-bot[bot]',
        APPROVALS: JSON.stringify([
          { login: 'wes', role: 'write', commit: head },
        ]),
      },
    });

    assert.deepEqual(ran, { status: 0, stdout: '', stderr: '' });
  });

  it('admission fails, and says why, when APPROVALS is not a list of approvals', () => {
    const ran = run('admission.mts', [], {
      cwd: ANYWHERE,
      environment: {
        HEAD: 'a'.repeat(40),
        BOT_NAME: 'bluerival-release-bot[bot]',
        APPROVALS: '{"login":"ada"}',
      },
    });

    assert.equal(ran.status, 1);
    assert.equal(ran.stdout, '');
    assert.match(ran.stderr, /^APPROVALS is not a list of approvals:\n /u);
  });

  it('queue-head prints wait while GitHub gives the head from before the push', () => {
    const ran = run('queue-head.mts', [], {
      cwd: ANYWHERE,
      environment: {
        READ: 'b'.repeat(40),
        PUSHED: 'a'.repeat(40),
        SEEN: 'false',
        READS: '0',
        LIMIT: '24',
      },
    });

    assert.deepEqual(ran, { status: 0, stdout: 'wait\n', stderr: '' });
  });

  it('queue-head reads the 64 character commit ids of a SHA-256 repository', () => {
    const ran = run('queue-head.mts', [], {
      cwd: ANYWHERE,
      environment: {
        READ: 'a'.repeat(64),
        PUSHED: 'a'.repeat(64),
        SEEN: 'false',
        READS: '0',
        LIMIT: '24',
      },
    });

    assert.deepEqual(ran, { status: 0, stdout: 'pushed\n', stderr: '' });
  });

  it('queue-head fails when a commit id has neither 40 nor 64 characters', () => {
    const ran = run('queue-head.mts', [], {
      cwd: ANYWHERE,
      environment: {
        READ: 'a'.repeat(41),
        PUSHED: 'a'.repeat(64),
        SEEN: 'false',
        READS: '0',
        LIMIT: '24',
      },
    });

    assert.equal(ran.status, 1);
    assert.match(
      ran.stderr,
      /^READ, PUSHED, SEEN, READS or LIMIT is not valid:\n /u,
    );
  });

  it('queue-head fails, and says why, when a read is not a commit', () => {
    const ran = run('queue-head.mts', [], {
      cwd: ANYWHERE,
      environment: {
        READ: 'main',
        PUSHED: 'a'.repeat(40),
        SEEN: 'false',
        READS: '0',
        LIMIT: '24',
      },
    });

    assert.equal(ran.status, 1);
    assert.equal(ran.stdout, '');
    assert.match(
      ran.stderr,
      /^READ, PUSHED, SEEN, READS or LIMIT is not valid:\n /u,
    );
  });

  it('checks prints the runs to start again for a failure from before the turn', () => {
    const ran = run('checks.mts', [], {
      cwd: ANYWHERE,
      environment: {
        CHECKS: JSON.stringify([
          {
            name: 'Test (Node 26)',
            bucket: 'fail',
            startedAt: '2026-12-21T17:00:00Z',
            link: 'https://github.com/o/r/actions/runs/111/job/9',
          },
        ]),
        SINCE: '2026-12-21T18:00:00Z',
        RERUN: 'false',
      },
    });

    assert.deepEqual(ran, { status: 0, stdout: 'rerun: 111\n', stderr: '' });
  });

  it('checks fails, and says why, when CHECKS is not a list of checks', () => {
    const ran = run('checks.mts', [], {
      cwd: ANYWHERE,
      environment: {
        CHECKS: '{"name":"CI"}',
        SINCE: '2026-12-21T18:00:00Z',
        RERUN: 'false',
      },
    });

    assert.equal(ran.status, 1);
    assert.equal(ran.stdout, '');
    assert.match(ran.stderr, /^CHECKS is not a list of checks:\n /u);
  });

  it('publish-tag prints latest for a version above the latest on npm', () => {
    const ran = run('publish-tag.mts', [], {
      cwd: ANYWHERE,
      environment: { VERSION: '4.1.13', LATEST: '4.1.12' },
    });

    assert.deepEqual(ran, { status: 0, stdout: 'latest\n', stderr: '' });
  });

  it('publish-tag prints previous for a version below the latest on npm', () => {
    const ran = run('publish-tag.mts', [], {
      cwd: ANYWHERE,
      environment: { VERSION: '4.1.12', LATEST: '4.1.13' },
    });

    assert.deepEqual(ran, { status: 0, stdout: 'previous\n', stderr: '' });
  });

  it('publish-tag fails, and says why, without LATEST', () => {
    const ran = run('publish-tag.mts', [], {
      cwd: ANYWHERE,
      environment: { VERSION: '4.1.12' },
    });

    assert.equal(ran.status, 1);
    assert.equal(ran.stdout, '');
    assert.match(ran.stderr, /^VERSION or LATEST is not valid:\n {2}LATEST: /u);
  });

  it('tag-release prints the folder, tag prefix and version a connector tag releases', () => {
    const ran = run('tag-release.mts', [], {
      cwd: ANYWHERE,
      environment: { TAG: 'qb-v0.4.1' },
    });

    assert.deepEqual(ran, {
      status: 0,
      stdout: 'directory=connectors/qb\nprefix=qb-\nversion=0.4.1\n',
      stderr: '',
    });
  });

  it('tag-release fails, and says why, for a tag that is no release tag', () => {
    const ran = run('tag-release.mts', [], {
      cwd: ANYWHERE,
      environment: { TAG: 'latest' },
    });

    assert.equal(ran.status, 1);
    assert.match(ran.stderr, /^"latest" is not a release tag/u);
  });

  it('tags prints one tag a line for each package a commit raises', () => {
    const repo = makeRepo('1.2.3');
    write(
      repo,
      'package.json',
      '{\n  "name": "sample",\n  "version": "1.2.4"\n}\n',
    );
    commitAll(repo, 'Set version: v1.2.4');

    const ran = run('tags.mts', [], { cwd: repo, environment: {} });

    removeRepo(repo);
    assert.deepEqual(ran, { status: 0, stdout: 'v1.2.4\n', stderr: '' });
  });

  it('release-order passes when the version below is on npm', () => {
    const ran = run('release-order.mts', [], {
      cwd: ANYWHERE,
      environment: {
        VERSION: '4.1.13',
        TAGS: 'v4.1.11\nv4.1.12\nv4.1.13\n',
        PUBLISHED: '["4.1.11","4.1.12"]',
      },
    });

    assert.deepEqual(ran, { status: 0, stdout: '', stderr: '' });
  });

  it('release-order fails, and names the release to publish first, when it is not', () => {
    const ran = run('release-order.mts', [], {
      cwd: ANYWHERE,
      environment: {
        VERSION: '4.1.13',
        TAGS: 'v4.1.11\nv4.1.12\nv4.1.13\n',
        PUBLISHED: '["4.1.11"]',
      },
    });

    assert.deepEqual(ran, {
      status: 1,
      stdout: '',
      stderr:
        '4.1.12 is not on npm yet. Releases are published in order: run the release of ' +
        'v4.1.12 first, then run this one again.\n',
    });
  });

  it('release-order fails when PUBLISHED is not JSON', () => {
    const ran = run('release-order.mts', [], {
      cwd: ANYWHERE,
      environment: {
        VERSION: '4.1.13',
        TAGS: 'v4.1.12',
        PUBLISHED: 'npm error',
      },
    });

    assert.equal(ran.status, 1);
    assert.equal(ran.stdout, '');
    assert.match(ran.stderr, /JSON/u);
  });

  it('release-order fails, and says why, when PUBLISHED is not a list of versions', () => {
    const ran = run('release-order.mts', [], {
      cwd: ANYWHERE,
      environment: {
        VERSION: '4.1.13',
        TAGS: 'v4.1.12',
        PUBLISHED: '"4.1.12"',
      },
    });

    assert.equal(ran.status, 1);
    assert.equal(ran.stdout, '');
    assert.match(ran.stderr, /^PUBLISHED is not a list of versions:\n /u);
  });

  it('change-scope prints the scope that BODY declares', () => {
    const ran = run('change-scope.mts', [], {
      cwd: ANYWHERE,
      environment: { BODY: 'A change.\n\nchange_scope: minor\n' },
    });

    assert.deepEqual(ran, { status: 0, stdout: 'minor\n', stderr: '' });
  });

  it('change-scope prints DEFAULT_SCOPE when there is no description', () => {
    const ran = run('change-scope.mts', [], {
      cwd: ANYWHERE,
      environment: { DEFAULT_SCOPE: 'revision' },
    });

    assert.deepEqual(ran, { status: 0, stdout: 'revision\n', stderr: '' });
  });

  it('change-scope fails, and says what to add, when no scope is declared', () => {
    const ran = run('change-scope.mts', [], { cwd: ANYWHERE, environment: {} });

    assert.deepEqual(ran, {
      status: 1,
      stdout: '',
      stderr:
        'change_scope: missing. Add one line to the description: ' +
        '"change_scope: revision", "change_scope: minor" or "change_scope: major".\n',
    });
  });

  it('change-scope refuses a description that is longer than a description can be', () => {
    const ran = run('change-scope.mts', [], {
      cwd: ANYWHERE,
      environment: { BODY: 'a'.repeat(100_001) },
    });

    assert.deepEqual(ran, {
      status: 1,
      stdout: '',
      stderr:
        'BODY or DEFAULT_SCOPE is not valid:\n' +
        '  BODY: Too big: expected string to have <=100000 characters\n',
    });
  });

  it('set-version fails, and says how it is used, without a scope', () => {
    const ran = run('set-version.mts', [], { cwd: ANYWHERE, environment: {} });

    assert.deepEqual(ran, {
      status: 1,
      stdout: '',
      stderr:
        'set-version: usage: set-version.mts [--preview] <revision|minor|major>\n',
    });
  });
});

describe('a release script that reads a repository, run as a command', () => {
  let repo = '';

  beforeEach(() => {
    repo = makeRepo('1.2.3');
  });

  afterEach(() => {
    removeRepo(repo);
  });

  it('set-version --preview prints the tags a merge now would make', () => {
    git(repo, ['checkout', '-q', '-b', 'change']);
    write(repo, 'src/a.ts', 'a\n');
    commitAll(repo, 'Add a');

    const ran = run('set-version.mts', ['--preview', 'minor'], {
      cwd: repo,
      environment: { BASE_REF: 'main', BODY: '## Change log\n- Fixed: a.' },
    });

    assert.deepEqual(ran, {
      status: 0,
      stdout: 'version: v1.3.0\n',
      stderr: '',
    });
  });
});
