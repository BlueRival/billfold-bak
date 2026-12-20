import { format } from 'node:util';
import type { Logger } from '../contract/logger';
import { createError } from '../model/errors';
import { err } from '../model/result';
import type { Result } from '../model/result';
import { BillfoldUsageError } from '../model/usage-error';

/** Runs code of a connector. What it throws is logged, and becomes an `internal` error. */
export async function guard<T>(
  logger: Logger,
  work: () => Result<T> | Promise<Result<T>>,
): Promise<Result<T>> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof BillfoldUsageError) {
      throw error;
    }
    logger.error('call_failed', { error: format('%s', error) });
    return err(createError('internal'));
  }
}
