// The pack test: packs the package exactly as it would be published, checks its files against
// the allow list (bin/pack-rules.mts), installs the packed file into an empty project, and
// loads each entry point there with import and with require (test/consumer/load.mjs).
// npm stays offline: the one dependency, zod, comes from the npm cache that `npm ci` filled.
// `npm run test:pack` runs it.

import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { Manifest, packProblems } from './pack-rules.mts';

const Packed = z.tuple([
  z.object({
    filename: z.string(),
    files: z.array(z.object({ path: z.string() })),
  }),
]);

const root = fileURLToPath(new URL('..', import.meta.url));

function npm(args: readonly string[], cwd: string): string {
  return execFileSync('npm', args, { cwd, encoding: 'utf8' });
}

// Packs into the folder, with the build that "prepack" runs. Returns the packed file's path
// and the paths of the files in it.
function pack(folder: string): { file: string; files: readonly string[] } {
  const output = npm(['pack', '--json', '--pack-destination', folder], root);
  const [packed] = Packed.parse(JSON.parse(output.slice(output.indexOf('['))));
  return {
    file: join(folder, packed.filename),
    files: packed.files.map(entry => entry.path),
  };
}

function installAndLoad(folder: string, file: string): void {
  writeFileSync(join(folder, 'package.json'), '{ "private": true }\n');
  const flags = ['--offline', '--ignore-scripts', '--no-audit', '--no-fund'];
  npm(['install', ...flags, file], folder);
  copyFileSync(
    join(root, 'test', 'consumer', 'load.mjs'),
    join(folder, 'load.mjs'),
  );
  execFileSync(process.execPath, ['load.mjs'], {
    cwd: folder,
    stdio: 'inherit',
  });
}

// Deletes the scratch folder, and only when it is inside the system's folder for temporary
// files, which is at least two levels below the root.
function removeScratch(folder: string): void {
  const base = realpathSync(tmpdir());
  const target = realpathSync(folder);
  const deepEnough = base.split(sep).filter(part => part !== '').length >= 2;
  if (!deepEnough || !target.startsWith(`${base}${sep}`)) {
    throw new Error(`Not deleting ${target}: it is not inside ${base}.`);
  }
  rmSync(target, { recursive: true, force: true });
}

function main(): number {
  const folder = mkdtempSync(join(tmpdir(), 'billfold-pack-'));
  try {
    const { file, files } = pack(folder);
    const manifest = Manifest.parse(
      JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')),
    );
    const problems = packProblems(files, manifest);
    for (const problem of problems) {
      console.error(problem);
    }
    if (problems.length > 0) {
      return 1;
    }
    installAndLoad(folder, file);
    console.log(
      `The packed package holds ${String(files.length)} files and loads.`,
    );
    return 0;
  } finally {
    removeScratch(folder);
  }
}

if (import.meta.main) {
  process.exitCode = main();
}
