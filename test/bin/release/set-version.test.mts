import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'vitest';
import { git, gitSucceeds } from '../../../bin/release/git.mts';
import { parseManifest } from '../../../bin/release/release-rules.mts';
import {
  main,
  setVersion,
  wantedVersions,
  type VersionChange,
} from '../../../bin/release/set-version.mts';
import {
  BOT,
  addConnector,
  commitAll,
  makeRepo,
  read,
  removeRepo,
  write,
} from './repo.mts';

const CHANGE_LOG = 'CHANGELOG.md';
const QB = 'connectors/qb';

// The change log entries and the day that every call of setVersion here gets.
const RELEASE = { entries: ['Fixed: a.'], today: '2026-01-02' };

// The version a package file holds.
function versionIn(repo: string, file: string): string {
  return parseManifest(read(repo, file)).version;
}

// The files the last commit changes.
function lastFiles(repo: string): readonly string[] {
  return git(repo, ['show', '--name-only', '--format=', 'HEAD']).split('\n');
}

// A repository with core at 1.2.3 and the connector qb at 0.4.0 on main, and the branch
// change checked out, with no commit of its own yet.
function makeWorkspace(): string {
  const repo = makeRepo('1.2.3');
  addConnector(repo, 'qb', '0.4.0');
  commitAll(repo, 'Add qb');
  git(repo, ['checkout', '-q', '-b', 'change']);
  return repo;
}

describe('setVersion', () => {
  let repo = '';
  let change: VersionChange = {
    repo,
    baseRef: 'main',
    scope: 'minor',
    bot: BOT,
    ...RELEASE,
  };

  beforeEach(() => {
    repo = makeWorkspace();
    change = { ...change, repo };
  });

  afterEach(() => {
    removeRepo(repo);
  });

  it('raises core alone for a change outside connectors, in one commit as the bot', () => {
    write(repo, 'src/a.ts', 'a\n');
    commitAll(repo, 'Add a');

    assert.deepEqual(setVersion(change), { tags: ['v1.3.0'], committed: true });
    assert.equal(versionIn(repo, 'package.json'), '1.3.0');
    assert.equal(versionIn(repo, 'package-lock.json'), '1.3.0');
    assert.equal(versionIn(repo, `${QB}/package.json`), '0.4.0');
    assert.equal(
      git(repo, [
        'log',
        '-1',
        '--format=%an <%ae>|%s|%(trailers:key=Version-Commit)',
      ]),
      'release[bot] <release[bot]@example.com>|Set version: v1.3.0|Version-Commit: true',
    );
    assert.deepEqual(lastFiles(repo), [
      CHANGE_LOG,
      'package-lock.json',
      'package.json',
    ]);
    assert.equal(git(repo, ['status', '--porcelain']), '');
  });

  it('raises a connector alone for a change to its code or its tests', () => {
    write(repo, `${QB}/src/a.ts`, 'a\n');
    write(repo, 'test/connectors/qb/a.test.ts', 'a\n');
    commitAll(repo, 'Change qb');

    assert.deepEqual(setVersion(change), {
      tags: ['qb-v0.5.0'],
      committed: true,
    });
    assert.equal(versionIn(repo, 'package.json'), '1.2.3');
    assert.equal(versionIn(repo, 'package-lock.json'), '1.2.3');
    assert.match(
      read(repo, 'package-lock.json'),
      /"connectors\/qb": \{\n\s+"name": "@sample\/qb",\n\s+"version": "0\.5\.0"/u,
    );
    assert.deepEqual(lastFiles(repo), [
      `${QB}/CHANGELOG.md`,
      `${QB}/package.json`,
      'package-lock.json',
    ]);
  });

  it('raises core and a connector together, each from its own version', () => {
    write(repo, 'src/a.ts', 'a\n');
    write(repo, `${QB}/src/a.ts`, 'a\n');
    commitAll(repo, 'Change both');

    assert.deepEqual(setVersion({ ...change, scope: 'revision' }), {
      tags: ['v1.2.4', 'qb-v0.4.1'],
      committed: true,
    });
    assert.equal(
      read(repo, `${QB}/${CHANGE_LOG}`),
      '# Change log\n\n## 0.4.1 - 2026-01-02\n\n- Fixed: a.\n',
    );
    assert.equal(
      git(repo, ['log', '-1', '--format=%s']),
      'Set version: v1.2.4, qb-v0.4.1',
    );
  });

  it('does not count its own version commit as a change of core', () => {
    write(repo, `${QB}/src/a.ts`, 'a\n');
    commitAll(repo, 'Change qb');
    setVersion(change);

    assert.deepEqual(setVersion(change), {
      tags: ['qb-v0.5.0'],
      committed: false,
    });
  });

  it('commits nothing when the branch already holds those versions', () => {
    write(repo, 'src/a.ts', 'a\n');
    commitAll(repo, 'Add a');
    setVersion(change);
    const before = git(repo, ['rev-parse', 'HEAD']);

    assert.deepEqual(setVersion(change), {
      tags: ['v1.3.0'],
      committed: false,
    });
    assert.equal(git(repo, ['rev-parse', 'HEAD']), before);
  });

  it('puts the release above the releases the change log already has', () => {
    const older = '## 1.2.3 - 2025-12-01\n\n- Fixed: c.\n';
    write(repo, CHANGE_LOG, `# Change log\n\n${older}`);
    commitAll(repo, 'Change log');

    setVersion(change);

    assert.equal(
      read(repo, CHANGE_LOG),
      `# Change log\n\n## 1.3.0 - 2026-01-02\n\n- Fixed: a.\n\n${older}`,
    );
  });

  it('replaces the entries of its release when they change, in a new commit', () => {
    write(repo, 'src/a.ts', 'a\n');
    commitAll(repo, 'Add a');
    setVersion(change);

    const result = setVersion({
      ...change,
      entries: ['Fixed: b.', 'Added: c.'],
      today: '2026-01-03',
    });

    assert.deepEqual(result, { tags: ['v1.3.0'], committed: true });
    assert.equal(
      read(repo, CHANGE_LOG),
      '# Change log\n\n## 1.3.0 - 2026-01-03\n\n- Fixed: b.\n- Added: c.\n',
    );
  });

  it('commits nothing for a branch that changes no file', () => {
    assert.deepEqual(setVersion(change), { tags: [], committed: false });
  });
});

describe('wantedVersions', () => {
  let repo = '';

  // The tags wantedVersions gives for a branch that changes core and qb.
  function wanted(): readonly string[] {
    return wantedVersions(repo, 'main', 'revision').map(
      bump => `${bump.package.tagPrefix}v${bump.version}`,
    );
  }

  beforeEach(() => {
    repo = makeWorkspace();
    write(repo, 'src/a.ts', 'a\n');
    write(repo, `${QB}/src/a.ts`, 'a\n');
    commitAll(repo, 'Change both');
  });

  afterEach(() => {
    removeRepo(repo);
  });

  it('counts each package from a release tag of its own that is higher than its version', () => {
    git(repo, ['tag', 'v1.4.0', 'main']);
    git(repo, ['tag', 'qb-v0.9.0', 'main']);
    git(repo, ['tag', 'v9.0.0-rc.1', 'main']);

    assert.deepEqual(wanted(), ['v1.4.1', 'qb-v0.9.1']);
  });

  it('leaves out a tag that the target branch does not hold', () => {
    git(repo, ['tag', 'v5.0.0']);

    assert.deepEqual(wanted(), ['v1.2.4', 'qb-v0.4.1']);
  });

  it('keeps the version of a connector that the target branch does not have yet', () => {
    addConnector(repo, 'xero', '0.1.0');
    commitAll(repo, 'Add xero');

    assert.deepEqual(wanted(), ['v1.2.4', 'qb-v0.4.1', 'xero-v0.1.0']);
  });
});

describe('set-version command line', () => {
  const env = {
    BASE_REF: 'main',
    BOT_NAME: BOT.name,
    BOT_EMAIL: BOT.email,
    BODY: '## Change log\n- Fixed: a.\n',
  };
  const now = new Date('2026-01-02T23:59:59Z');
  let repo = '';

  // The subjects of the commits the branch has on top of main, newest first.
  function onTop(): readonly string[] {
    return git(repo, ['log', '--format=%s', 'main..HEAD']).split('\n');
  }

  // Moves main on by one commit that writes the file, and goes back to the branch.
  function moveMain(file: string, text: string): void {
    git(repo, ['checkout', '-q', 'main']);
    write(repo, file, text);
    commitAll(repo, `Write ${file}`);
    git(repo, ['checkout', '-q', 'change']);
  }

  beforeEach(() => {
    repo = makeRepo('1.2.3');
    git(repo, ['checkout', '-q', '-b', 'change']);
    write(repo, 'a.txt', 'a\n');
    commitAll(repo, 'Add a');
  });

  afterEach(() => {
    removeRepo(repo);
  });

  it('sets the version, and leaves a branch that already holds it as it is', () => {
    assert.equal(
      main(['minor'], env, { repo, now }),
      'version: v1.3.0 (committed)',
    );
    const tip = git(repo, ['rev-parse', 'HEAD']);

    assert.equal(
      main(['minor'], env, { repo, now }),
      'version: v1.3.0 (unchanged)',
    );
    assert.equal(git(repo, ['rev-parse', 'HEAD']), tip);
  });

  it('puts the version commit last, on top of the target branch as it is now', () => {
    moveMain('b.txt', 'b\n');

    main(['minor'], env, { repo, now });

    assert.deepEqual(onTop(), ['Set version: v1.3.0', 'Add a']);
    assert.ok(
      gitSucceeds(repo, ['merge-base', '--is-ancestor', 'main', 'HEAD']),
    );
    assert.equal(git(repo, ['status', '--porcelain']), '');
  });

  it('replaces a version commit that a newer release on the target branch made stale', () => {
    main(['minor'], env, { repo, now });
    moveMain('package.json', '{ "name": "sample", "version": "1.3.0" }\n');

    assert.equal(
      main(['revision'], env, { repo, now }),
      'version: v1.3.1 (committed)',
    );
    assert.deepEqual(onTop(), ['Set version: v1.3.1', 'Add a']);
  });

  it('says why when the branch does not apply on the target, and leaves it as it was', () => {
    moveMain('a.txt', 'not a\n');
    const before = git(repo, ['rev-parse', 'HEAD']);

    assert.equal(
      main(['minor'], env, { repo, now }),
      'needs hands: conflict in "Add a"',
    );
    assert.equal(git(repo, ['rev-parse', 'HEAD']), before);
    assert.equal(git(repo, ['status', '--porcelain']), '');
  });

  it('writes the entries of the description under the day of the call, in UTC', () => {
    main(['minor'], env, { repo, now });

    assert.equal(
      read(repo, CHANGE_LOG),
      '# Change log\n\n## 1.3.0 - 2026-01-02\n\n- Fixed: a.\n',
    );
  });

  it('writes the default entry for a description without a change log', () => {
    const dependencyBot = {
      ...env,
      BODY: 'Bumps a from 1 to 2.',
      DEFAULT_ENTRY: 'Internal: Bump a from 1 to 2',
    };

    main(['revision'], dependencyBot, { repo, now });

    assert.equal(
      read(repo, CHANGE_LOG),
      '# Change log\n\n## 1.2.4 - 2026-01-02\n\n- Internal: Bump a from 1 to 2\n',
    );
  });

  it('with --preview, prints the version a merge now would get, and changes nothing', () => {
    const before = git(repo, ['rev-parse', 'HEAD']);

    assert.equal(
      main(['--preview', 'minor'], env, { repo, now }),
      'version: v1.3.0',
    );
    assert.equal(git(repo, ['rev-parse', 'HEAD']), before);
  });

  it.each([[['minor']], [['--preview', 'minor']]])(
    'with %j, refuses a description without a change log, and changes nothing',
    args => {
      const before = git(repo, ['rev-parse', 'HEAD']);

      assert.throws(
        () => main(args, { ...env, BODY: 'A fix.' }, { repo, now }),
        {
          message: /^Change log: missing\. Add a section "## Change log"/u,
        },
      );
      assert.equal(git(repo, ['rev-parse', 'HEAD']), before);
      assert.equal(git(repo, ['status', '--porcelain']), '');
    },
  );

  it('refuses to set the version without the identity of the bot', () => {
    assert.throws(
      () =>
        main(['minor'], { BASE_REF: 'main', BODY: env.BODY }, { repo, now }),
      /BOT_NAME and BOT_EMAIL are required/,
    );
  });

  it.each([
    ['without a scope', []],
    ['with --preview and no scope', ['--preview']],
  ])('refuses a command line %s, and says how it is used', (_what, args) => {
    assert.throws(() => main(args, env, { repo, now }), {
      message: 'usage: set-version.mts [--preview] <revision|minor|major>',
    });
  });

  it.each([[['patch']], [['--preview', 'patch']]])(
    'refuses the unknown scope of %j',
    args => {
      assert.throws(() => main(args, env, { repo, now }), {
        message: 'scope "patch" is not revision, minor or major',
      });
    },
  );

  it('refuses a target branch that is set and empty', () => {
    assert.throws(
      () => main(['minor'], { ...env, BASE_REF: '' }, { repo, now }),
      {
        message:
          'BASE_REF is not valid. Name the target branch as this clone knows it, ' +
          'or leave BASE_REF out for origin/main.',
      },
    );
  });

  it('counts from origin/main when no target branch is named', () => {
    git(repo, ['update-ref', 'refs/remotes/origin/main', 'main']);
    assert.equal(
      main(['--preview', 'revision'], { BODY: env.BODY }, { repo, now }),
      'version: v1.2.4',
    );
  });
});
