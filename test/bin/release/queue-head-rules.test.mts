import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { queueHead } from '../../../bin/release/queue-head-rules.mts';

const PUSHED = 'a'.repeat(40);
const BEFORE = 'b'.repeat(40);
const OTHER = 'c'.repeat(40);
const LIMIT = 24;

describe('queueHead', () => {
  it('takes the pushed commit as the head', () => {
    assert.equal(
      queueHead({
        read: PUSHED,
        pushed: PUSHED,
        seen: false,
        reads: 0,
        limit: LIMIT,
      }),
      'pushed',
    );
  });

  it('waits when GitHub still gives the head from before the push', () => {
    assert.equal(
      queueHead({
        read: BEFORE,
        pushed: PUSHED,
        seen: false,
        reads: 0,
        limit: LIMIT,
      }),
      'wait',
    );
  });

  it('waits up to the last read below the limit', () => {
    assert.equal(
      queueHead({
        read: BEFORE,
        pushed: PUSHED,
        seen: false,
        reads: LIMIT - 1,
        limit: LIMIT,
      }),
      'wait',
    );
  });

  it('stops as moved once the limit of reads is reached', () => {
    assert.equal(
      queueHead({
        read: BEFORE,
        pushed: PUSHED,
        seen: false,
        reads: LIMIT,
        limit: LIMIT,
      }),
      'moved',
    );
  });

  it('stops as moved when another head follows the pushed one', () => {
    assert.equal(
      queueHead({
        read: OTHER,
        pushed: PUSHED,
        seen: true,
        reads: 1,
        limit: LIMIT,
      }),
      'moved',
    );
  });

  it('keeps the pushed commit as the head after it was seen', () => {
    assert.equal(
      queueHead({
        read: PUSHED,
        pushed: PUSHED,
        seen: true,
        reads: 9,
        limit: LIMIT,
      }),
      'pushed',
    );
  });
});
