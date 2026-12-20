import { describe, expect, it } from 'vitest';
import { standsIn } from '../../../src/testkit/contract/leaks';

describe('standsIn', () => {
  it('finds a part that is the whole text', () => {
    expect(standsIn('v1', 'v1')).toBe(true);
  });

  it('finds a part between other characters', () => {
    expect(standsIn('Ada (v1).', 'v1')).toBe(true);
  });

  it('does not find a part inside a word', () => {
    expect(standsIn('abcv1', 'v1')).toBe(false);
    expect(standsIn('v12', 'v1')).toBe(false);
  });

  it('finds a later match after one inside a word', () => {
    expect(standsIn('v12 v1', 'v1')).toBe(true);
  });

  it('does not find a part that is not there', () => {
    expect(standsIn('Ada', 'v1')).toBe(false);
  });
});
