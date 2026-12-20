import { expect, test } from 'vitest';
import { createError } from '../../../src/model/errors';
import type { Page } from '../../../src/model/operations';
import { err, ok } from '../../../src/model/result';
import type { Result } from '../../../src/model/result';
import { allItems } from '../../../src/runtime/pages';
import type { ReadPage } from '../../../src/runtime/pages';
import { mockLogger } from '../../../src/testkit/logger';

/** Gives these pages one after the other, and keeps the cursors it was asked for. */
function mockPages(pages: readonly Result<Page<string>>[]) {
  const asked: (string | undefined)[] = [];
  const read: ReadPage<string> = async cursor => {
    const result = pages[asked.length] ?? err(createError('not_found'));
    asked.push(cursor);
    return await Promise.resolve(result);
  };
  return { asked, read };
}

const counting: ReadPage<string> = async cursor =>
  await Promise.resolve(
    ok({ items: [], nextCursor: String(Number(cursor ?? '0') + 1) }),
  );

async function collect(read: ReadPage<string>, first?: string) {
  const logger = mockLogger();
  const results: Result<string>[] = [];
  const settings = { logger, operation: 'item.list' };
  for await (const one of allItems(read, first, settings)) {
    results.push(one);
  }
  return { results, entries: logger.entries };
}

test('gives the items of each page, and goes on from its cursor', async () => {
  const { asked, read } = mockPages([
    ok({ items: ['a', 'b'], nextCursor: 'two' }),
    ok({ items: [], nextCursor: 'three' }),
    ok({ items: ['c'] }),
  ]);
  const { results } = await collect(read, 'one');
  expect(results).toStrictEqual([ok('a'), ok('b'), ok('c')]);
  expect(asked).toStrictEqual(['one', 'two', 'three']);
});

test('ends with the error of a page', async () => {
  const { asked, read } = mockPages([
    ok({ items: ['a'], nextCursor: 'two' }),
    err(createError('unavailable')),
  ]);
  const { results } = await collect(read);
  expect(results).toStrictEqual([ok('a'), err(createError('unavailable'))]);
  expect(asked).toHaveLength(2);
});

test('reads no page that the host does not get to', async () => {
  const { asked, read } = mockPages([
    ok({ items: ['a', 'b'], nextCursor: 'two' }),
  ]);
  const settings = { logger: mockLogger(), operation: 'item.list' };
  for await (const one of allItems(read, undefined, settings)) {
    expect(one).toStrictEqual(ok('a'));
    break;
  }
  expect(asked).toHaveLength(1);
});

test('stops when a cursor comes back', async () => {
  const { asked, read } = mockPages([
    ok({ items: ['a'], nextCursor: 'two' }),
    ok({ items: ['b'], nextCursor: 'one' }),
  ]);
  const { results, entries } = await collect(read, 'one');
  expect(results.at(-1)).toStrictEqual(
    err(createError('internal', { operation: 'item.list' })),
  );
  expect(asked).toHaveLength(2);
  expect(entries).toMatchObject([{ level: 'error', event: 'list_endless' }]);
});

test('stops after 10000 pages', async () => {
  const { results, entries } = await collect(counting);
  expect(results).toHaveLength(1);
  expect(entries).toMatchObject([{ fields: { pages: 10_000 } }]);
});
