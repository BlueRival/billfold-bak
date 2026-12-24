// The comparison of the measured metrics with their bars, on made-up numbers.

import { describe, expect, it } from 'vitest';
import {
  compare,
  failing,
  scorecardScore,
  type Metrics,
} from '../../bin/metrics.mts';

const BARS: Metrics = {
  lineCoverage: 100,
  branchCoverage: 100,
  testCount: 50,
  testSeconds: 2,
  lintWarnings: 0,
  packageBytes: 10_000,
  openVulnerabilities: 0,
  scorecard: 7.7,
};

describe('compare', () => {
  it('finds nothing when every metric is at its bar', () => {
    expect(compare(BARS, BARS)).toEqual({ worse: [], better: [] });
  });

  it.each([
    ['lineCoverage', 99.5],
    ['branchCoverage', 90],
    ['testCount', 49],
    ['testSeconds', 3],
    ['lintWarnings', 1],
    ['packageBytes', 10_001],
    ['openVulnerabilities', 1],
    ['scorecard', 7.6],
  ] as const)('finds that %s is worse at %d', (name, value) => {
    expect(compare(BARS, { ...BARS, [name]: value })).toEqual({
      worse: [name],
      better: [],
    });
  });

  it('finds what is better, so that its bar can move', () => {
    const measured = {
      ...BARS,
      testCount: 60,
      packageBytes: 9000,
      scorecard: 8.1,
    };
    expect(compare(BARS, measured)).toEqual({
      worse: [],
      better: ['testCount', 'packageBytes', 'scorecard'],
    });
  });
});

describe('failing', () => {
  it('fails on a worse metric that ratchets', () => {
    expect(failing(['testCount', 'lintWarnings'], '0.3.0')).toEqual([
      'testCount',
      'lintWarnings',
    ]);
  });

  it('never fails on the test run time, which depends on the machine', () => {
    expect(failing(['testSeconds'], '2.0.0')).toEqual([]);
  });

  it.each(['0.0.1', '0.9.9'])(
    'does not fail on the package size at version %s',
    version => {
      expect(failing(['packageBytes'], version)).toEqual([]);
    },
  );

  it.each(['1.0.0', '12.1.0'])(
    'fails on the package size from version %s',
    version => {
      expect(failing(['packageBytes'], version)).toEqual(['packageBytes']);
    },
  );
});

describe('scorecardScore', () => {
  it('reads the score of a Scorecard result', () => {
    const answer = { date: '2026-12-22', score: 7.7, checks: [] };
    expect(scorecardScore(JSON.stringify(answer))).toBe(7.7);
  });

  it('refuses an answer that is not JSON', () => {
    expect(() => scorecardScore('<html>')).toThrow();
  });

  it.each([{}, { score: 11 }, { score: '7.7' }])(
    'refuses an answer that is not a Scorecard result: %j',
    answer => {
      expect(() => scorecardScore(JSON.stringify(answer))).toThrow();
    },
  );
});
