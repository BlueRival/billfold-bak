// The comparison of the measured metrics with their bars, on made-up numbers.

import { describe, expect, it } from 'vitest';
import { compare, type Metrics } from '../../bin/metrics.mts';

const BARS: Metrics = {
  lineCoverage: 100,
  branchCoverage: 100,
  testCount: 50,
  testSeconds: 2,
  lintWarnings: 0,
  packageBytes: 10_000,
  openVulnerabilities: 0,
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
  ] as const)('finds that %s is worse at %d', (name, value) => {
    expect(compare(BARS, { ...BARS, [name]: value })).toEqual({
      worse: [name],
      better: [],
    });
  });

  it('finds what is better, so that its bar can move', () => {
    const measured = { ...BARS, testCount: 60, packageBytes: 9000 };
    expect(compare(BARS, measured)).toEqual({
      worse: [],
      better: ['testCount', 'packageBytes'],
    });
  });
});
