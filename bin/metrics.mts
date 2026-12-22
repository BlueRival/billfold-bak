// Measures the health of the repository and compares it with the bars in metrics.json. Fails
// when a metric is worse than its bar. The run time of the tests depends on the machine, so
// it is reported and fails nothing. The size of the package ratchets only from version 1.0.0,
// so before that it is reported and fails nothing. The OpenSSF Scorecard score and the OpenSSF
// Best Practices level come from their public APIs. With --update the bar of each metric that
// is better moves.
// test/bin/metrics.test.mts runs the comparison on made-up numbers.

import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// The levels of OpenSSF Best Practices, lowest first. `none` is a project that is not registered.
// https://github.com/coreinfrastructure/best-practices-badge/blob/main/doc/api.md
const Level = z.enum(['none', 'in_progress', 'passing', 'silver', 'gold']);
type Level = z.infer<typeof Level>;

const Metrics = z
  .strictObject({
    lineCoverage: z.number(),
    branchCoverage: z.number(),
    testCount: z.number(),
    testSeconds: z.number(),
    lintWarnings: z.number(),
    packageBytes: z.number(),
    openVulnerabilities: z.number(),
    scorecard: z.number().min(0).max(10),
    bestPracticesLevel: Level,
  })
  .readonly();
export type Metrics = z.infer<typeof Metrics>;

const Name = Metrics.unwrap().keyof();
type Name = z.infer<typeof Name>;

const HIGHER_IS_BETTER: readonly Name[] = [
  'lineCoverage',
  'branchCoverage',
  'testCount',
  'scorecard',
  'bestPracticesLevel',
];
const DEPENDS_ON_THE_MACHINE: readonly Name[] = ['testSeconds'];
const RATCHETS_FROM_1_0_0: readonly Name[] = ['packageBytes'];

type Comparison = {
  readonly worse: readonly Name[];
  readonly better: readonly Name[];
};

/** Which measured metrics are worse than their bars, and which are better. */
export function compare(bars: Metrics, measured: Metrics): Comparison {
  const value = (metrics: Metrics, name: Name): number => {
    const found = metrics[name];
    return typeof found === 'number' ? found : Level.options.indexOf(found);
  };
  const gain = (name: Name): number =>
    HIGHER_IS_BETTER.includes(name)
      ? value(measured, name) - value(bars, name)
      : value(bars, name) - value(measured, name);
  return {
    worse: Name.options.filter(name => gain(name) < 0),
    better: Name.options.filter(name => gain(name) > 0),
  };
}

/** The worse metrics that fail the run, for a package at this version. */
export function failing(
  worse: readonly Name[],
  version: string,
): readonly Name[] {
  const major = Number(version.split('.')[0]);
  return worse.filter(
    name =>
      !DEPENDS_ON_THE_MACHINE.includes(name) &&
      (major >= 1 || !RATCHETS_FROM_1_0_0.includes(name)),
  );
}

const Share = z.object({ pct: z.number() });
const Coverage = z.object({
  total: z.object({ lines: Share, branches: Share }),
});
const TestRun = z.object({
  numTotalTests: z.number(),
  startTime: z.number(),
  testResults: z.array(z.object({ endTime: z.number() })),
});
const LintRun = z.object({ diagnostics: z.array(z.object({})) });
const Packed = z.tuple([z.object({ unpackedSize: z.number() })]);
const Audit = z.object({
  metadata: z.object({ vulnerabilities: z.object({ total: z.number() }) }),
});

const Scorecard = z.object({ score: z.number().min(0).max(10) });
// A search by the address of the repository finds at most one project.
const BestPractices = z
  .array(z.object({ badge_level: Level.exclude(['none']) }))
  .max(1);

/** The score in the text of an answer of the Scorecard API. */
export function scorecardScore(answer: string): number {
  return Scorecard.parse(JSON.parse(answer)).score;
}

/** The level in the text of an answer of the Best Practices search by repository address. */
export function bestPracticesLevel(answer: string): Level {
  return BestPractices.parse(JSON.parse(answer))[0]?.badge_level ?? 'none';
}

const REPOSITORY = 'github.com/BlueRival/billfold';

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url} answered ${String(response.status)}.`);
  }
  return await response.text();
}

async function measureOpenSsf(): Promise<
  Pick<Metrics, 'scorecard' | 'bestPracticesLevel'>
> {
  const [scorecard, bestPractices] = await Promise.all([
    fetchText(`https://api.scorecard.dev/projects/${REPOSITORY}`),
    fetchText(
      `https://www.bestpractices.dev/projects.json?url=${encodeURIComponent(`https://${REPOSITORY}`)}`,
    ),
  ]);
  return {
    scorecard: scorecardScore(scorecard),
    bestPracticesLevel: bestPracticesLevel(bestPractices),
  };
}

const root = fileURLToPath(new URL('..', import.meta.url));
const barsFile = join(root, 'metrics.json');
const PackageFile = z.object({ version: z.string() });

type Tests = Pick<
  Metrics,
  'lineCoverage' | 'branchCoverage' | 'testCount' | 'testSeconds'
>;

function measureTests(): Tests {
  const resultsFile = join(root, 'coverage', 'results.json');
  execFileSync(
    join(root, 'node_modules', '.bin', 'vitest'),
    ['run', '--coverage', '--reporter=json', `--outputFile=${resultsFile}`],
    { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] },
  );
  const summaryFile = join(root, 'coverage', 'coverage-summary.json');
  const { total } = Coverage.parse(
    JSON.parse(readFileSync(summaryFile, 'utf8')),
  );
  const run = TestRun.parse(JSON.parse(readFileSync(resultsFile, 'utf8')));
  const end = Math.max(...run.testResults.map(file => file.endTime));
  return {
    lineCoverage: total.lines.pct,
    branchCoverage: total.branches.pct,
    testCount: run.numTotalTests,
    testSeconds: Math.round((end - run.startTime) / 100) / 10,
  };
}

// The linter's exit code is not 0 when it finds something, and that is counted here.
function measureLint(): number {
  const run = spawnSync(
    join(root, 'node_modules', '.bin', 'oxlint'),
    ['--format', 'json'],
    { cwd: root, encoding: 'utf8' },
  );
  return LintRun.parse(JSON.parse(run.stdout)).diagnostics.length;
}

// The size of the files in the package. Its compressed size differs between machines.
function measurePackage(): number {
  const output = execFileSync(
    'npm',
    ['pack', '--dry-run', '--json', '--ignore-scripts'],
    { cwd: root, encoding: 'utf8' },
  );
  return Packed.parse(JSON.parse(output))[0].unpackedSize;
}

// The known vulnerabilities in the installed dependencies, of every severity. npm audit's
// exit code is not 0 when it finds one, and that is counted here.
function measureVulnerabilities(): number {
  const run = spawnSync('npm', ['audit', '--json'], {
    cwd: root,
    encoding: 'utf8',
  });
  return Audit.parse(JSON.parse(run.stdout)).metadata.vulnerabilities.total;
}

async function measure(): Promise<Metrics> {
  execFileSync(process.execPath, [join(root, 'bin', 'build.mts')], {
    stdio: 'inherit',
  });
  return {
    ...measureTests(),
    lintWarnings: measureLint(),
    packageBytes: measurePackage(),
    openVulnerabilities: measureVulnerabilities(),
    ...(await measureOpenSsf()),
  };
}

// Prints each metric with its bar. Returns the exit code: 0 when none is worse.
async function main(update: boolean): Promise<number> {
  const bars = Metrics.parse(JSON.parse(readFileSync(barsFile, 'utf8')));
  const measured = await measure();
  const { worse, better } = compare(bars, measured);
  for (const name of Name.options) {
    const verdict = worse.includes(name) ? ' WORSE' : '';
    console.log(
      `${name}: ${String(measured[name])} (bar ${String(bars[name])})${verdict}`,
    );
  }
  if (update) {
    const moved = better.map(name => [name, measured[name]]);
    const next = Metrics.parse({ ...bars, ...Object.fromEntries(moved) });
    writeFileSync(barsFile, `${JSON.stringify(next, null, 2)}\n`);
  }
  const { version } = PackageFile.parse(
    JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')),
  );
  return failing(worse, version).length === 0 ? 0 : 1;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.includes('--update'));
}
