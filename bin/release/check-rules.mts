// What the release queue makes of the required checks of the commit it waits on. A check
// that failed before this turn of the queue began is a result from an earlier turn: when the
// queue pushed no new commit, for example because the branch was already up to date, GitHub
// still shows it. The queue runs its workflow run again, once, and waits for the new result.
// Only a failure from this turn ends the turn, and so does an old failure the queue cannot
// run again because it is not a workflow run of this repository.

/** One required check, as `gh pr checks --json name,bucket,startedAt,link` gives it. */
export interface Check {
  readonly name: string;
  /** pass, fail, pending, skipping or cancel. */
  readonly bucket: string;
  readonly startedAt: string;
  readonly link: string;
}

/** What the queue does next. */
export type ChecksVerdict =
  | { readonly verdict: 'pass' }
  | { readonly verdict: 'wait' }
  | { readonly verdict: 'failed'; readonly names: readonly string[] }
  | { readonly verdict: 'rerun'; readonly runs: readonly string[] };

const RUN_LINK = /\/actions\/runs\/(\d+)(?:\/|$)/u;

/**
 * What the checks mean, given when this turn began (`since`) and whether the queue already
 * ran the old failures again in this turn (`rerun`).
 */
export function checksVerdict(
  checks: readonly Check[],
  since: string,
  rerun: boolean,
): ChecksVerdict {
  const start = Date.parse(since);
  const failed = checks.filter(check => check.bucket === 'fail');
  const old = failed.filter(check => Date.parse(check.startedAt) < start);
  const stuck = failed.filter(
    check => !old.includes(check) || (!rerun && runOf(check) === undefined),
  );
  if (stuck.length > 0) {
    return { verdict: 'failed', names: stuck.map(check => check.name) };
  }
  if (old.length > 0 && !rerun) {
    return {
      verdict: 'rerun',
      runs: [...new Set(old.map(runOf))].filter(isRun),
    };
  }
  const waiting =
    checks.length === 0 ||
    checks.some(
      check => check.bucket !== 'pass' && check.bucket !== 'skipping',
    );
  return waiting ? { verdict: 'wait' } : { verdict: 'pass' };
}

// The id of the workflow run a check belongs to, when it is one.
function runOf(check: Check): string | undefined {
  return RUN_LINK.exec(check.link)?.[1];
}

function isRun(run: string | undefined): run is string {
  return run !== undefined;
}
