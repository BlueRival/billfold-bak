import type { Logger } from '../contract/logger';
import { createError } from '../model/errors';
import type { Page } from '../model/operations';
import { err, ok } from '../model/result';
import type { Result } from '../model/result';

const MAX_PAGES = 10_000;

export type ReadPage<T> = (
  cursor: string | undefined,
) => Promise<Result<Page<T>>>;

/**
 * Gives every item of a list, page after page. An error is the last thing it gives. A list that
 * comes back to a page it had, or has too many pages, ends with `internal`.
 */
export async function* allItems<T>(
  read: ReadPage<T>,
  first: string | undefined,
  {
    logger,
    operation,
  }: { readonly logger: Logger; readonly operation: string },
): AsyncGenerator<Result<T>, void, undefined> {
  const seen = new Set<string | undefined>();
  let cursor = first;
  while (seen.size < MAX_PAGES && !seen.has(cursor)) {
    seen.add(cursor);
    const page = await read(cursor);
    if (!page.ok) {
      yield page;
      return;
    }
    for (const item of page.value.items) {
      yield ok(item);
    }
    cursor = page.value.nextCursor;
    if (cursor === undefined) {
      return;
    }
  }
  logger.error('list_endless', { operation, pages: seen.size });
  yield err(createError('internal', { operation }));
}
