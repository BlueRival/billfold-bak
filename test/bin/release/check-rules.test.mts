import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
  checksVerdict,
  type Check,
} from '../../../bin/release/check-rules.mts';

const SINCE = '2026-12-21T18:00:00Z';
const BEFORE = '2026-12-21T17:00:00Z';
const AFTER = '2026-12-21T18:05:00Z';
const RUN = 'https://github.com/o/r/actions/runs/111/job/9';

function check(bucket: string, startedAt: string, link = RUN): Check {
  return { name: `check ${bucket}`, bucket, startedAt, link };
}

describe('checksVerdict', () => {
  it('passes when every check passed or was skipped', () => {
    assert.deepEqual(
      checksVerdict(
        [check('pass', AFTER), check('skipping', AFTER)],
        SINCE,
        false,
      ),
      { verdict: 'pass' },
    );
  });

  it('waits while no check has reported', () => {
    assert.deepEqual(checksVerdict([], SINCE, false), { verdict: 'wait' });
  });

  it('waits while a check is pending or was cancelled', () => {
    assert.deepEqual(
      checksVerdict(
        [check('pass', AFTER), check('pending', AFTER), check('cancel', AFTER)],
        SINCE,
        false,
      ),
      { verdict: 'wait' },
    );
  });

  it('fails on a check that failed in this turn', () => {
    assert.deepEqual(
      checksVerdict([check('fail', AFTER), check('pass', AFTER)], SINCE, false),
      { verdict: 'failed', names: ['check fail'] },
    );
  });

  it('runs again, once, each run whose check failed before this turn', () => {
    const other = 'https://github.com/o/r/actions/runs/222/job/8';
    assert.deepEqual(
      checksVerdict(
        [
          check('fail', BEFORE),
          { name: 'second', bucket: 'fail', startedAt: BEFORE, link: RUN },
          { name: 'third', bucket: 'fail', startedAt: BEFORE, link: other },
        ],
        SINCE,
        false,
      ),
      { verdict: 'rerun', runs: ['111', '222'] },
    );
  });

  it('waits for the new result once the runs were started again', () => {
    assert.deepEqual(checksVerdict([check('fail', BEFORE)], SINCE, true), {
      verdict: 'wait',
    });
  });

  it('fails on an old failure that is not a workflow run it can start again', () => {
    assert.deepEqual(
      checksVerdict(
        [check('fail', BEFORE, 'https://github.com/o/r/runs/5')],
        SINCE,
        false,
      ),
      { verdict: 'failed', names: ['check fail'] },
    );
  });

  it('fails on a new failure even while old ones wait for their rerun', () => {
    assert.deepEqual(
      checksVerdict(
        [
          check('fail', BEFORE),
          { name: 'new', bucket: 'fail', startedAt: AFTER, link: RUN },
        ],
        SINCE,
        true,
      ),
      { verdict: 'failed', names: ['new'] },
    );
  });

  it('counts a check that started at the start of the turn as new', () => {
    assert.deepEqual(checksVerdict([check('fail', SINCE)], SINCE, false), {
      verdict: 'failed',
      names: ['check fail'],
    });
  });
});
