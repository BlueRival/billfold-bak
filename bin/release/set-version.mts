// Makes the checked out pull request branch ready to merge: it puts the branch on top of
// its target branch as it is now, without the version commits it held, and adds one commit
// last. That commit raises each package the branch changes (packages.mts says which files
// belong to which package) to the version that follows its version on the target, and
// writes that version's entries into the package's change log. The release queue runs it right before the merge,
// one pull request at a time. It commits and never pushes, so the caller decides when the
// result is published. It resets the working tree, so run it in a clean clone.
//
//   node set-version.mts <scope>             set the version (needs BOT_NAME and BOT_EMAIL)
//   node set-version.mts --preview <scope>   only print the tags a merge now would get
//
// BASE_REF names the target branch as this clone knows it. BODY is the description of the
// pull request: its section "## Change log" lists the entries. DEFAULT_ENTRY is the entry
// of an author that cannot write that section. Both are text that anyone can write, so they
// travel in the environment and never in a command line. Run inside the repository.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import {
  baseRefOf,
  botOf,
  git,
  gitSucceeds,
  identity,
  type Bot,
  type Environment,
} from './git.mts';
import {
  highestVersion,
  nextVersion,
  parseManifest,
  parseScope,
  readChangeLog,
  withRelease,
  type Release,
  type Scope,
} from './release-rules.mts';
import { lockWithVersion, manifestWithVersion } from './package-files.mts';
import { CORE, packagesOfPaths, tagOf, type Package } from './packages.mts';
import { parseWith } from './parse.mts';
import { rebuildBranch } from './rebuild-branch.mts';

const LOCK = 'package-lock.json';
const CHANGE_LOG = { file: 'CHANGELOG.md', start: '# Change log\n' } as const;

// Generous: longer than a description is, and longer than an entry is.
const MAX_BODY_LENGTH = 100_000;
const MAX_ENTRY_LENGTH = 1000;

// Where the change log entries come from. A pull request without a description has an
// empty BODY. The environment holds much more, which passes.
const changeLogEnvironmentSchema = z.object({
  BODY: z.string().max(MAX_BODY_LENGTH).default(''),
  DEFAULT_ENTRY: z.string().max(MAX_ENTRY_LENGTH).default(''),
});

const USAGE = 'usage: set-version.mts [--preview] <revision|minor|major>';

/**
 * What setVersion works on: a repository, its target branch, the scope, the bot, the change
 * log entries of the change, and the day, as yyyy-mm-dd.
 */
export interface VersionChange {
  readonly repo: string;
  readonly baseRef: string;
  readonly scope: Scope;
  readonly bot: Bot;
  readonly entries: readonly string[];
  readonly today: string;
}

/** One package the branch releases, and the version it gets. */
export interface Bump {
  readonly package: Package;
  readonly version: string;
}

/** What setVersion did: the tags of the releases the branch holds, and whether that took a commit. */
export interface VersionSet {
  readonly tags: readonly string[];
  readonly committed: boolean;
}

// The path of a file of the package, from the root of the repository.
function inPackage(pkg: Package, file: string): string {
  return pkg.directory === CORE.directory ? file : `${pkg.directory}/${file}`;
}

function list(text: string): readonly string[] {
  return text === '' ? [] : text.split('\n');
}

// The files the commits of the branch change, leaving out its version commits. Each commit
// prints a NUL, the value of its trailer, and the files it changes.
function changedPaths(repo: string, baseRef: string): readonly string[] {
  const log = git(repo, [
    'log',
    '--no-merges',
    '--name-only',
    '--format=%x00%(trailers:key=Version-Commit,valueonly)',
    `${baseRef}..HEAD`,
  ]);
  return log
    .split('\0')
    .map(commit => list(commit.trim()))
    .filter(([trailer]) => trailer !== 'true')
    .flatMap(lines => lines.filter(line => line !== '' && line !== 'true'));
}

// The version a package is raised from: the higher of its version on the target branch and
// its highest release tag that branch holds. Both are read because either can be behind: a
// version that was never released must not be lowered by an older tag, and a tag must not
// be reused when the package file was left behind. Undefined for a package the target
// branch does not have yet.
function baseVersion(
  repo: string,
  baseRef: string,
  pkg: Package,
): string | undefined {
  const manifest = `${baseRef}:${inPackage(pkg, 'package.json')}`;
  if (!gitSucceeds(repo, ['cat-file', '-e', manifest])) {
    return undefined;
  }
  const { version } = parseManifest(git(repo, ['show', manifest]));
  const prefix = `${pkg.tagPrefix}v`;
  const tags = list(
    git(repo, ['tag', '--list', `${prefix}*`, '--merged', baseRef]),
  );
  return highestVersion([
    version,
    ...tags.map(tag => tag.slice(prefix.length)),
  ]);
}

// The version of the package as the branch has it.
function ownVersion(repo: string, pkg: Package): string {
  const path = join(repo, inPackage(pkg, 'package.json'));
  return parseManifest(readFileSync(path, 'utf8')).version;
}

/**
 * The packages the branch changes, each with the version it must hold: the one that
 * follows its version on the target branch. A new package keeps the version it has.
 */
export function wantedVersions(
  repo: string,
  baseRef: string,
  scope: Scope,
): readonly Bump[] {
  return packagesOfPaths(changedPaths(repo, baseRef)).map(pkg => {
    const base = baseVersion(repo, baseRef, pkg);
    const version =
      base === undefined ? ownVersion(repo, pkg) : nextVersion(base, scope);
    return { package: pkg, version };
  });
}

function tagsOf(bumps: readonly Bump[]): readonly string[] {
  return bumps.map(bump => tagOf(bump.package, bump.version));
}

function rewrite(path: string, change: (text: string) => string): void {
  writeFileSync(path, change(readFileSync(path, 'utf8')));
}

// The text of the change log in the working tree, or what it starts with when it is not there.
function changeLogText(path: string): string {
  return existsSync(path) ? readFileSync(path, 'utf8') : CHANGE_LOG.start;
}

// Writes the version into the package files, and the release into the package's change log,
// as its newest release. A change log the package does not have yet is started.
function writeRelease(repo: string, bump: Bump, release: Release): void {
  rewrite(join(repo, inPackage(bump.package, 'package.json')), text =>
    manifestWithVersion(text, bump.version),
  );
  rewrite(join(repo, LOCK), text =>
    lockWithVersion(text, bump.package, bump.version),
  );
  const log = join(repo, inPackage(bump.package, CHANGE_LOG.file));
  writeFileSync(log, withRelease(changeLogText(log), release));
}

// The files a version commit holds.
function filesOf(bumps: readonly Bump[]): readonly string[] {
  return [
    LOCK,
    ...bumps.flatMap(({ package: pkg }) => [
      inPackage(pkg, 'package.json'),
      inPackage(pkg, CHANGE_LOG.file),
    ]),
  ];
}

/**
 * Sets the version of each package the branch changes, in its package files, writes the
 * release into its change log, and commits them as the bot, in one commit.
 */
export function setVersion(change: VersionChange): VersionSet {
  const { repo, baseRef, scope, bot, entries, today } = change;
  const bumps = wantedVersions(repo, baseRef, scope);
  for (const bump of bumps) {
    writeRelease(repo, bump, { version: bump.version, date: today, entries });
  }
  const tags = tagsOf(bumps);
  const files = filesOf(bumps);
  git(repo, ['add', ...files]);
  if (gitSucceeds(repo, ['diff', '--cached', '--quiet', '--', ...files])) {
    return { tags, committed: false };
  }
  // Two -m options make the trailer its own paragraph, which is where git looks for one.
  // The trailer is how the rebuild of a branch finds this commit and leaves it out.
  git(
    repo,
    ['-c', 'commit.gpgsign=false', 'commit', '-q', '--no-verify']
      .concat(['-m', `Set version: ${tags.join(', ')}`])
      .concat(['-m', 'Version-Commit: true', '--', ...files]),
    identity(bot),
  );
  return { tags, committed: true };
}

// How a set of tags reads in the line the command prints.
function shown(tags: readonly string[]): string {
  return tags.length === 0 ? 'none' : tags.join(', ');
}

// Whether the commit holds the same files as HEAD, and sits on top of the target branch.
function sameAs(repo: string, commit: string, baseRef: string): boolean {
  return (
    gitSucceeds(repo, ['diff', '--quiet', commit, 'HEAD']) &&
    gitSucceeds(repo, ['merge-base', '--is-ancestor', baseRef, commit])
  );
}

// Puts the checked out branch on its target without its version commits, then sets the
// version. A branch that held the same result already is left as it was, so a run that
// changes nothing pushes nothing.
function rebuildAndSet(change: VersionChange): string {
  const { repo, baseRef, bot } = change;
  const branch = git(repo, ['symbolic-ref', '--short', 'HEAD']);
  const old = git(repo, ['rev-parse', 'HEAD']);
  const rebuilt = rebuildBranch({ repo, branch, onto: baseRef, bot });
  if (rebuilt.status === 'needs hands') {
    return `needs hands: ${rebuilt.reason}`;
  }
  git(repo, ['reset', '-q', '--hard', branch]);
  const { tags } = setVersion(change);
  if (sameAs(repo, old, baseRef)) {
    git(repo, ['reset', '-q', '--hard', old]);
    return `version: ${shown(tags)} (unchanged)`;
  }
  return `version: ${shown(tags)} (committed)`;
}

// The scope the command line names.
function scopeOf(text?: string): Scope {
  if (text === undefined) {
    throw new Error(USAGE);
  }
  return parseScope(text);
}

// The change log entries of the pull request. Throws when its description lists none.
function entriesOf(environment: Environment): readonly string[] {
  const input = parseWith(
    changeLogEnvironmentSchema,
    // Only the two variables, read by name: the rest of the environment may hold secrets.
    {
      BODY: environment['BODY'],
      DEFAULT_ENTRY: environment['DEFAULT_ENTRY'],
    },
    'BODY or DEFAULT_ENTRY is not valid',
  );
  return readChangeLog(input.BODY, input.DEFAULT_ENTRY);
}

/** Where and when a command runs: the repository, and the moment of the call. */
export interface Call {
  readonly repo: string;
  /** Its day, in UTC, is the day of the release. */
  readonly now: Readonly<Date>;
}

/** Does what the command line asks, in the repository of the call. Returns the line to print. */
export function main(
  args: readonly string[],
  environment: Environment,
  { repo, now }: Call,
): string {
  const [first, second] = args;
  const baseRef = baseRefOf(environment);
  if (first === '--preview') {
    const scope = scopeOf(second);
    entriesOf(environment);
    return `version: ${shown(tagsOf(wantedVersions(repo, baseRef, scope)))}`;
  }
  const scope = scopeOf(first);
  const bot = botOf(environment);
  const entries = entriesOf(environment);
  const today = now.toISOString().slice(0, 10);
  return rebuildAndSet({ repo, baseRef, scope, bot, entries, today });
}

if (import.meta.main) {
  try {
    const call = { repo: process.cwd(), now: new Date() };
    console.log(main(process.argv.slice(2), process.env, call));
  } catch (caught) {
    if (!(caught instanceof Error)) {
      throw caught;
    }
    console.error(`set-version: ${caught.message}`);
    process.exitCode = 1;
  }
}
