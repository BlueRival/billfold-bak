// The pack test: packs the package exactly as it would be published, checks its files against
// the allow list (bin/pack-rules.mts), installs the packed file into an empty project, and
// loads each entry point there with import and with require (test/consumer/load.mjs). Then it
// runs there the examples of the website's overview page (bin/example-rules.mts).
// npm prefers its cache, and fetches from the registry only what the cache lacks: the one
// dependency, zod, has an exact version in package.json.
// `npm run test:pack` runs it.

import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { exampleFault, examplePrograms } from './example-rules.mts';
import { Manifest, packProblems } from './pack-rules.mts';

const Packed = z.tuple([
  z.object({
    filename: z.string(),
    files: z.array(z.object({ path: z.string() })),
  }),
]);

const root = fileURLToPath(new URL('..', import.meta.url));
const examples = join(root, 'site', 'pages', 'overview', 'examples');

// A program that runs longer than this, in milliseconds, is stopped.
const EXAMPLE_LIMIT = 10_000;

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
  const flags = [
    '--prefer-offline',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
  ];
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

// Runs every program of every example, in the order of the files' names, in the folder where
// the package is installed. Returns what is wrong with each run that failed.
function runExamples(folder: string): readonly string[] {
  const files = readdirSync(examples)
    .filter(file => file.endsWith('.md'))
    .toSorted((one, other) => one.localeCompare(other));
  const programs = files.flatMap(file =>
    examplePrograms(file, readFileSync(join(examples, file), 'utf8')),
  );
  return programs
    .map(program => {
      writeFileSync(join(folder, 'example.mjs'), program.code);
      const run = spawnSync(process.execPath, ['example.mjs'], {
        cwd: folder,
        encoding: 'utf8',
        timeout: EXAMPLE_LIMIT,
        killSignal: 'SIGKILL',
      });
      const failure =
        run.status === 0
          ? ''
          : `exit ${String(run.status)}, signal ${String(run.signal)}`;
      return exampleFault(program, {
        failure,
        stdout: run.stdout,
        stderr: run.stderr,
      });
    })
    .filter(fault => fault !== '');
}

function report(problems: readonly string[]): boolean {
  for (const problem of problems) {
    console.error(problem);
  }
  return problems.length === 0;
}

// The scratch folder is new and at least two levels below the root, and everything the test
// writes is in its project folder. Deletes the project folder only when it is inside the
// scratch folder, then the scratch folder, which rmdir removes only when it is empty.
function removeScratch(scratch: string, folder: string): void {
  const base = realpathSync(scratch);
  const target = realpathSync(folder);
  const deepEnough = base.split(sep).filter(part => part !== '').length >= 2;
  if (!deepEnough || !target.startsWith(`${base}${sep}`)) {
    throw new Error(`Not deleting ${target}: it is not inside ${base}.`);
  }
  rmSync(target, { recursive: true, force: true });
  rmdirSync(base);
}

function main(): number {
  const scratch = mkdtempSync(join(tmpdir(), 'billfold-pack-'));
  const folder = join(scratch, 'project');
  mkdirSync(folder);
  try {
    const { file, files } = pack(folder);
    const manifest = Manifest.parse(
      JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')),
    );
    if (!report(packProblems(files, manifest))) {
      return 1;
    }
    installAndLoad(folder, file);
    if (!report(runExamples(folder))) {
      return 1;
    }
    console.log(
      `The packed package holds ${String(files.length)} files, loads, and runs the examples.`,
    );
    return 0;
  } finally {
    removeScratch(scratch, folder);
  }
}

if (import.meta.main) {
  process.exitCode = main();
}
