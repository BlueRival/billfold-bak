import { createError } from '../../src/model/errors';
import type { RecordType } from '../../src/model/objects';
import type { Capabilities } from '../../src/model/operations';
import { err, ok } from '../../src/model/result';
import type { Result } from '../../src/model/result';
import type { Connection } from '../../src/runtime/connection';
import type { Records } from '../../src/runtime/records';
import { runClientSuite } from '../../src/testkit/client/suite';
import { fullBooks } from './connectors';

/**
 * Runs the suite once, so the first test of a file does not carry the cost of
 * compiling the schemas and the code that every run uses.
 */
export async function warmUp(): Promise<void> {
  await faultsOf(fullBooks);
}

export type Break = (books: Connection) => Partial<Connection>;

/** Runs the suite with books that are changed first. Each fault is one line of text. */
export async function faultsOf(
  make: typeof fullBooks,
  change: Break = () => ({}),
): Promise<readonly string[]> {
  const { clock, host } = make();
  const open = async (): Promise<Connection> => {
    const books = await host.open();
    return { ...books, ...change(books) };
  };
  const issues = await clock.run(runClientSuite({ open }));
  return issues.map(({ path, message }) => `${path}: ${message}`);
}

/** The records of one type, where some of the operations do something else. */
export const records = <K extends RecordType>(
  part: Records<K>,
  change: Partial<Records<K>>,
): Records<K> => ({
  list: async query => await part.list(query),
  all: query => part.all(query),
  get: async id => await part.get(id),
  create: async input => await part.create(input),
  update: async (id, changes, options) =>
    await part.update(id, changes, options),
  void: async (id, options) => await part.void(id, options),
  delete: async (id, options) => await part.delete(id, options),
  listDeleted: async query => await part.listDeleted(query),
  ...change,
});

export const map = <T>(answer: Result<T>, to: (value: T) => T): Result<T> =>
  answer.ok ? ok(to(answer.value)) : answer;

/** Changes what the books say of one type of record. The books stay as they are. */
export const say =
  (
    type: RecordType,
    change: (
      table: NonNullable<Capabilities['objects'][RecordType]>,
    ) => Partial<NonNullable<Capabilities['objects'][RecordType]>>,
  ): Break =>
  books => {
    const told = books.capabilities();
    const table = told.objects[type];
    const objects =
      table === undefined
        ? told.objects
        : { ...told.objects, [type]: { ...table, ...change(table) } };
    return { capabilities: () => ({ ...told, objects }) };
  };

/** An answer to a call that went wrong. */
export const failed = async () =>
  await Promise.resolve(err(createError('unavailable')));

/** A list that ends with an error before its first record. */
export async function* brokenList(): AsyncGenerator<
  Result<never>,
  void,
  undefined
> {
  yield await Promise.resolve(err(createError('timeout')));
}

export const untimed = <T extends { createdAt?: string; updatedAt?: string }>({
  createdAt: _createdAt,
  updatedAt: _updatedAt,
  ...record
}: T) => record;
