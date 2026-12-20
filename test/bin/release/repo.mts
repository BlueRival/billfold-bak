import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  git,
  type Bot,
  type GitEnvironment,
} from '../../../bin/release/git.mts';
import { scratchIn } from '../../../bin/release/scratch.mts';

const scratch = scratchIn(tmpdir());

const AUTHOR: GitEnvironment = {
  GIT_AUTHOR_NAME: 'Author',
  GIT_AUTHOR_EMAIL: 'author@example.com',
  GIT_COMMITTER_NAME: 'Author',
  GIT_COMMITTER_EMAIL: 'author@example.com',
  GIT_AUTHOR_DATE: '2000-01-01T00:00:00Z',
  GIT_COMMITTER_DATE: '2000-01-01T00:00:00Z',
};

export const BOT: Bot = {
  name: 'release[bot]',
  email: 'release[bot]@example.com',
};

/** Writes a file of the repository, making its folder when it is not there. */
export function write(repo: string, file: string, text: string): void {
  const path = join(repo, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/** The text of a file of the repository. */
export function read(repo: string, file: string): string {
  return readFileSync(join(repo, file), 'utf8');
}

/** Commits everything in the working tree. Returns the id of the commit. */
export function commitAll(repo: string, message: string): string {
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '--no-verify', '-m', message], AUTHOR);
  return git(repo, ['rev-parse', 'HEAD']);
}

/**
 * A new repository in a scratch folder with one commit on main: a package at the given
 * version.
 */
export function makeRepo(version: string): string {
  const repo = scratch.make();
  git(repo, ['init', '-q', '-b', 'main']);
  const manifest = { name: 'sample', version };
  const lock = {
    name: 'sample',
    version,
    lockfileVersion: 3,
    packages: { '': { name: 'sample', version } },
  };
  write(repo, 'package.json', `${JSON.stringify(manifest, null, 2)}\n`);
  write(repo, 'package-lock.json', `${JSON.stringify(lock, null, 2)}\n`);
  commitAll(repo, 'Start');
  return repo;
}

/**
 * Adds the package of a connector at the given version to the working tree, and its entry
 * to the lock, as npm writes them for a workspace. Commits nothing.
 */
export function addConnector(repo: string, id: string, version: string): void {
  const directory = `connectors/${id}`;
  const name = `@sample/${id}`;
  write(
    repo,
    `${directory}/package.json`,
    `${JSON.stringify({ name, version }, null, 2)}\n`,
  );
  const entry = `    "${directory}": {\n      "name": "${name}",\n      "version": "${version}"\n    }`;
  const lock = read(repo, 'package-lock.json').replace(
    '\n    }\n  }\n}\n',
    `\n    },\n${entry}\n  }\n}\n`,
  );
  write(repo, 'package-lock.json', lock);
}

/** Removes a repository that makeRepo made. */
export function removeRepo(repo: string): void {
  scratch.remove(repo);
}
