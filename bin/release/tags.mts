// Prints the release tags a commit on main makes, one a line: one for each package whose
// version the commit raises, or adds, compared with its first parent. For the merge of a
// pull request that is each package the pull request releases. The workflow that runs on
// main creates the tags. Run inside the repository.
//
//   node tags.mts [commit]   the commit defaults to HEAD

import { git, gitSucceeds } from './git.mts';
import { CORE, POINTER, connector, tagOf, type Package } from './packages.mts';
import { parseManifest } from './release-rules.mts';

function manifestPath(pkg: Package): string {
  return pkg.directory === CORE.directory
    ? 'package.json'
    : `${pkg.directory}/package.json`;
}

// The version of a package at a commit; undefined when the commit does not hold it.
function versionAt(
  repo: string,
  commit: string,
  pkg: Package,
): string | undefined {
  const object = `${commit}:${manifestPath(pkg)}`;
  if (!gitSucceeds(repo, ['cat-file', '-e', object])) {
    return undefined;
  }
  return parseManifest(git(repo, ['show', object])).version;
}

// Core, billfold, then each connector the commit holds, by id. A folder under connectors
// without a package.json is no package.
function packagesAt(repo: string, commit: string): readonly Package[] {
  const listed = git(repo, [
    'ls-tree',
    '--name-only',
    `${commit}:connectors`,
  ]).split('\n');
  const connectors = listed
    .filter(id => id !== '')
    .map(id => connector(id))
    .filter(pkg => versionAt(repo, commit, pkg) !== undefined);
  return [CORE, POINTER, ...connectors];
}

// What ls-tree needs to list connectors: a commit without that folder holds no connector.
function holdsConnectors(repo: string, commit: string): boolean {
  return gitSucceeds(repo, ['cat-file', '-e', `${commit}:connectors`]);
}

/** The tags of the releases a commit makes, core first, then billfold, then connectors by id. */
export function releaseTags(repo: string, commit: string): readonly string[] {
  const parent = `${commit}^1`;
  if (!gitSucceeds(repo, ['rev-parse', '--verify', '-q', parent])) {
    return [];
  }
  const packages = holdsConnectors(repo, commit)
    ? packagesAt(repo, commit)
    : [CORE, POINTER];
  return packages.flatMap(pkg => {
    const version = versionAt(repo, commit, pkg);
    const before = versionAt(repo, parent, pkg);
    return version === undefined || version === before
      ? []
      : [tagOf(pkg, version)];
  });
}

if (import.meta.main) {
  try {
    const tags = releaseTags(process.cwd(), process.argv[2] ?? 'HEAD');
    for (const tag of tags) {
      console.log(tag);
    }
  } catch (caught) {
    if (!(caught instanceof Error)) {
      throw caught;
    }
    console.error(caught.message);
    process.exitCode = 1;
  }
}
