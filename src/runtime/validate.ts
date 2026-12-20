import type { z } from 'zod';
import type { Logger } from '../contract/logger';
import { createError } from '../model/errors';
import type { ErrorCode } from '../model/errors';
import { err, ok } from '../model/result';
import type { Result } from '../model/result';
import type { Issue } from './enforce';

interface Problem {
  readonly path: readonly PropertyKey[];
  readonly message: string;
  /** The keys that should not be there. zod names them only in its message. */
  readonly keys?: readonly string[];
}

function toIssues({ path, message, keys }: Problem): readonly Issue[] {
  return keys === undefined
    ? [{ path: path.join('.'), message }]
    : keys.map(key => ({
        path: [...path, key].join('.'),
        message: 'There is no such field.',
      }));
}

/** Reads a value through its schema. The issues name each part that does not match. */
export function validate<T, I>(
  schema: z.ZodType<T, I>,
  value: I,
  code: ErrorCode = 'validation_failed',
): Result<T> {
  const parsed = schema.safeParse(value);
  return parsed.success
    ? ok(parsed.data)
    : err(
        createError(code, {
          issues: parsed.error.issues.flatMap(issue => toIssues(issue)),
        }),
      );
}

/**
 * Reads what a connector gave through its schema. The log says which parts do not match, and
 * the host does not see them, because it cannot correct them.
 */
export function validateAnswer<T, I>(
  schema: z.ZodType<T, I>,
  value: I,
  {
    logger,
    operation,
  }: { readonly logger: Logger; readonly operation: string },
): Result<T> {
  const parsed = schema.safeParse(value);
  if (parsed.success) {
    return ok(parsed.data);
  }
  const issues = parsed.error.issues.flatMap(issue => toIssues(issue));
  const paths = issues.map(issue => issue.path).join(' ');
  logger.error('answer_invalid', { operation, paths });
  return err(createError('response_invalid'));
}
