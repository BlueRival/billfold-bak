import { describe, expect, it } from 'vitest';
import {
  BillfoldError,
  ErrorCode,
  createError,
} from '../../../src/model/errors';
import { err, ok } from '../../../src/model/result';

describe('createError', () => {
  it.each(ErrorCode.options)('gives %s a message and a valid shape', code => {
    const error = createError(code);
    expect(BillfoldError.parse(error)).toEqual(error);
  });

  it('marks as retryable only what can succeed later without a change', () => {
    const retryable = ErrorCode.options.filter(
      code => createError(code).retryable,
    );
    expect(retryable).toEqual([
      'rate_limited',
      'quota_exhausted',
      'unavailable',
      'timeout',
    ]);
  });

  it('keeps the details it is given', () => {
    expect(
      createError('rejected', {
        reason: 'period_closed',
        operation: 'invoice.create',
        issues: [{ path: 'issueDate', message: 'The period is closed.' }],
      }),
    ).toMatchObject({
      code: 'rejected',
      reason: 'period_closed',
      operation: 'invoice.create',
      issues: [{ path: 'issueDate', message: 'The period is closed.' }],
    });
  });
});

describe('Result', () => {
  it('holds a value or an error', () => {
    const error = createError('not_found');
    expect(ok(5)).toEqual({ ok: true, value: 5 });
    expect(err(error)).toEqual({ ok: false, error });
  });
});
