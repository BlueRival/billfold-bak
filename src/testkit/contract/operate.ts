// Calls one operation of a handle with the input of a fixture.

import { z } from 'zod';
import { createError } from '../../model/errors';
import { LedgerQuery } from '../../model/operations';
import type { Operation } from '../../model/operations';
import { err, ok } from '../../model/result';
import type { Result } from '../../model/result';
import type { Connection } from '../../runtime/connection';
import { partOf } from '../client/parts';
import type { Part } from '../client/parts';
import type { Fixture, FixtureObject } from './fixtures';

/** The id that every call by id names. The mock fetch answers whatever the id is. */
export const FIXTURE_ID = '1';

const AnObject = z.looseObject({});

/** What a call gave: a record, a page, or nothing. */
export type Outcome = Result<object | undefined>;

/** The input of a fixture, or no fields when it has none. */
export const inputOf = ({ input }: Fixture): object =>
  AnObject.safeParse(input).data ?? {};

const nothing = (answer: Result<void>): Outcome =>
  answer.ok ? ok(undefined) : answer;

type Call = (part: Part, input: object) => Promise<Outcome>;

/** Each operation, called on a part of the handle. */
const CALLS: Readonly<Record<Operation, Call>> = {
  list: async (part, input) => await part.list(input),
  get: async part => await part.get(FIXTURE_ID),
  create: async (part, input) => await part.create(input),
  update: async (part, input) => await part.update(FIXTURE_ID, input),
  void: async part => await part.void(FIXTURE_ID),
  delete: async part => nothing(await part.delete(FIXTURE_ID)),
  list_deleted: async (part, input) => await part.listDeleted(input),
};

async function onLedger(books: Connection, fixture: Fixture): Promise<Outcome> {
  const query = LedgerQuery.safeParse(fixture.input);
  return query.success
    ? await books.ledgerLines.list(query.data)
    : err(createError('validation_failed'));
}

/** Calls the operation of a fixture on its object. */
export async function operate(
  books: Connection,
  object: FixtureObject,
  fixture: Fixture,
): Promise<Outcome> {
  if (object === 'company') {
    return await books.company.get();
  }
  if (object === 'ledger_line') {
    return await onLedger(books, fixture);
  }
  return await CALLS[fixture.operation](
    partOf(books, object),
    inputOf(fixture),
  );
}

/** The objects that have a list. */
export type Listed = Exclude<FixtureObject, 'company'>;

/** Every item of a list, page after page, as the handle gives them. */
export async function walk(
  books: Connection,
  object: Listed,
  fixture: Fixture,
): Promise<readonly Outcome[]> {
  // Only a list whose first page came back is walked, so the input of a ledger is a valid query.
  const items =
    object === 'ledger_line'
      ? books.ledgerLines.all(LedgerQuery.parse(fixture.input))
      : partOf(books, object).all(inputOf(fixture));
  const found: Outcome[] = [];
  for await (const one of items) {
    found.push(one);
  }
  return found;
}
