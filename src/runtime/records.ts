import { z } from 'zod';
import type { HandlerOf } from '../contract/handlers';
import { LedgerLine } from '../model/journals';
import { RECORD_SCHEMAS } from '../model/objects';
import type {
  CreateInputOf,
  ReadOf,
  RecordType,
  UpdateInputOf,
} from '../model/objects';
import {
  DeletedQuery,
  DeletedRecord,
  LedgerQuery,
  ListQuery,
  UpdateOptions,
} from '../model/operations';
import type {
  Capabilities,
  ObjectCapabilities,
  Page,
} from '../model/operations';
import { RemoteId } from '../model/primitives';
import type { CurrencyCode } from '../model/primitives';
import { ok } from '../model/result';
import type { Result } from '../model/result';
import type { CallOptions, Caller, Place } from './call';
import {
  findForeignCurrency,
  findRoleProblem,
  findTooOld,
  findUntracked,
  findUnversioned,
} from './checks';
import { findUnsupported } from './enforce';
import type { Issue, Write } from './enforce';
import { allItems } from './pages';
import { runPage, runStep } from './step';
import { validate } from './validate';

type ListInput = z.input<typeof ListQuery>;
type LedgerInput = z.input<typeof LedgerQuery>;
type DeletedInput = z.input<typeof DeletedQuery>;

/** What can be done with one type of record. `capabilities()` says which of it works. */
export interface Records<K extends RecordType> {
  /** Gives one page. */
  list(
    query?: ListInput,
    options?: CallOptions,
  ): Promise<Result<Page<ReadOf<K>>>>;
  /** Gives every record, page after page. An error is the last thing it gives. */
  all(
    query?: ListInput,
    options?: CallOptions,
  ): AsyncGenerator<Result<ReadOf<K>>, void, undefined>;
  get(id: string, options?: CallOptions): Promise<Result<ReadOf<K>>>;
  create(
    input: CreateInputOf<K>,
    options?: CallOptions,
  ): Promise<Result<ReadOf<K>>>;
  /** Changes the fields that are given, and leaves the others. */
  update(
    id: string,
    changes: UpdateInputOf<K>,
    options?: ChangeOptions,
  ): Promise<Result<ReadOf<K>>>;
  void(id: string, options?: ChangeOptions): Promise<Result<ReadOf<K>>>;
  delete(id: string, options?: ChangeOptions): Promise<Result<void>>;
  listDeleted(
    query: DeletedInput,
    options?: CallOptions,
  ): Promise<Result<Page<DeletedRecord>>>;
}

/** What a host may give a call that changes a record. */
export type ChangeOptions = UpdateOptions & CallOptions;

/** Every debit and credit of the books. Read only. */
export interface LedgerLines {
  list(
    query: LedgerInput,
    options?: CallOptions,
  ): Promise<Result<Page<LedgerLine>>>;
  all(
    query: LedgerInput,
    options?: CallOptions,
  ): AsyncGenerator<Result<LedgerLine>, void, undefined>;
}

interface Target {
  readonly id: RemoteId;
  readonly options: UpdateOptions;
}

const Named = z.object({ id: RemoteId });
const NOTHING = z.void();
const noIssues = (): readonly Issue[] => [];

// The signal is for the call; the connector gets only the rest.
function readTarget(
  id: string,
  { signal: _signal, ...options }: ChangeOptions,
): Result<Target> {
  const named = validate(Named, { id });
  const checked = validate(UpdateOptions, options);
  if (!named.ok) {
    return named;
  }
  return checked.ok ? ok({ ...named.value, options: checked.value }) : checked;
}

function toChange<U>(
  target: Target,
  changes: Result<U>,
): Result<Target & { readonly changes: U }> {
  return changes.ok ? ok({ ...target, changes: changes.value }) : changes;
}

const RecordFields = z.record(z.string(), z.json());

interface Ability {
  readonly can: ObjectCapabilities;
  readonly roles: Capabilities['contactRoles'];
}

/** Checks each field that is written, and the roles of a contact. */
function findInRecord(
  record: object,
  write: Write,
  { can, roles }: Ability,
): readonly Issue[] {
  const fields = RecordFields.parse(record);
  return [
    ...findUnsupported(fields, can, write),
    ...findRoleProblem(fields, roles),
  ];
}

/** The same query for the page that a cursor names. */
function goOnWith<Q extends object>(query: Q, cursor: string | undefined): Q {
  return cursor === undefined ? query : { ...query, cursor };
}

/** Reads the home currency of the books. */
export type ReadHome = (options: CallOptions) => Promise<Result<CurrencyCode>>;

class RecordCalls<K extends RecordType> implements Records<K> {
  readonly #caller: Caller;
  readonly #type: K;
  readonly #readHome: ReadHome;

  constructor(caller: Caller, type: K, readHome: ReadHome) {
    this.#caller = caller;
    this.#type = type;
    this.#readHome = readHome;
  }

  async list(
    query: ListInput = {},
    { signal }: CallOptions = {},
  ): Promise<Result<Page<ReadOf<K>>>> {
    return await runPage(this.#caller, {
      type: this.#type,
      operation: 'list',
      signal,
      input: validate(ListQuery, query),
      check: findUntracked,
      send: async (place, asked) =>
        await this.#handler(place)?.list?.(place.ctx, asked),
      item: RECORD_SCHEMAS[this.#type].read,
    });
  }

  all(
    query: ListInput = {},
    options: CallOptions = {},
  ): AsyncGenerator<Result<ReadOf<K>>, void, undefined> {
    return allItems(
      async cursor => await this.list(goOnWith(query, cursor), options),
      query.cursor,
      {
        logger: this.#caller.services.logger,
        operation: `${this.#type}.list`,
      },
    );
  }

  async get(
    id: string,
    { signal }: CallOptions = {},
  ): Promise<Result<ReadOf<K>>> {
    return await runStep(this.#caller, {
      type: this.#type,
      operation: 'get',
      signal,
      input: validate(Named, { id }),
      check: noIssues,
      send: async (place, named) =>
        await this.#handler(place)?.get?.(place.ctx, named.id),
      answer: () => RECORD_SCHEMAS[this.#type].read,
    });
  }

  async create(
    input: CreateInputOf<K>,
    { signal }: CallOptions = {},
  ): Promise<Result<ReadOf<K>>> {
    const { read, create } = RECORD_SCHEMAS[this.#type];
    return await runStep(this.#caller, {
      type: this.#type,
      operation: 'create',
      signal,
      input: validate(create, input),
      check: (record, can, { contactRoles: roles }) =>
        findInRecord(record, 'create', { can, roles }),
      look: async (record, all) =>
        await this.#findForeign(record, { all, signal }),
      send: async (place, record) =>
        await this.#handler(place)?.create?.(place.ctx, record),
      answer: () => read,
    });
  }

  async update(
    id: string,
    changes: UpdateInputOf<K>,
    options: ChangeOptions = {},
  ): Promise<Result<ReadOf<K>>> {
    const { read, update } = RECORD_SCHEMAS[this.#type];
    const target = readTarget(id, options);
    const checked = validate(update, changes);
    const { signal } = options;
    return await runStep(this.#caller, {
      type: this.#type,
      operation: 'update',
      signal,
      input: target.ok ? toChange(target.value, checked) : target,
      check: (asked, can, { contactRoles: roles }) => [
        ...findInRecord(asked.changes, 'update', { can, roles }),
        ...findUnversioned(asked.options, can),
      ],
      look: async (asked, all) =>
        await this.#findForeign(asked.changes, { all, signal }),
      send: async (place, asked) =>
        await this.#handler(place)?.update?.(
          place.ctx,
          asked.id,
          asked.changes,
          asked.options,
        ),
      answer: () => read,
    });
  }

  async void(
    id: string,
    options: ChangeOptions = {},
  ): Promise<Result<ReadOf<K>>> {
    return await runStep(this.#caller, {
      type: this.#type,
      operation: 'void',
      signal: options.signal,
      input: readTarget(id, options),
      check: (target, can) => findUnversioned(target.options, can),
      send: async (place, target) =>
        await this.#handler(place)?.void?.(
          place.ctx,
          target.id,
          target.options,
        ),
      answer: () => RECORD_SCHEMAS[this.#type].read,
    });
  }

  async delete(id: string, options: ChangeOptions = {}): Promise<Result<void>> {
    return await runStep(this.#caller, {
      type: this.#type,
      operation: 'delete',
      signal: options.signal,
      input: readTarget(id, options),
      check: (target, can) => findUnversioned(target.options, can),
      send: async (place, target) =>
        await this.#handler(place)?.delete?.(
          place.ctx,
          target.id,
          target.options,
        ),
      answer: () => NOTHING,
    });
  }

  async listDeleted(
    query: DeletedInput,
    { signal }: CallOptions = {},
  ): Promise<Result<Page<DeletedRecord>>> {
    const { clock } = this.#caller.services;
    return await runPage(this.#caller, {
      type: this.#type,
      operation: 'list_deleted',
      signal,
      input: validate(DeletedQuery, query),
      check: (asked, can) => findTooOld(asked, can, clock.now()),
      send: async (place, asked) =>
        await this.#handler(place)?.listDeleted?.(place.ctx, asked),
      item: DeletedRecord,
    });
  }

  #handler({ adapter }: Place): HandlerOf<K> | undefined {
    return adapter.objects[this.#type];
  }

  async #findForeign(
    record: object,
    {
      all: { currencies },
      signal,
    }: CallOptions & { readonly all: Capabilities },
  ): Promise<Result<readonly Issue[]>> {
    const fields = RecordFields.parse(record);
    if (currencies === 'any' || fields['currency'] === undefined) {
      return ok([]);
    }
    const home = await this.#readHome({ signal });
    return home.ok ? ok(findForeignCurrency(fields, home.value)) : home;
  }
}

/** The operations on one type of record. */
export function createRecords<K extends RecordType>(
  caller: Caller,
  type: K,
  readHome: ReadHome,
): Records<K> {
  return new RecordCalls(caller, type, readHome);
}

/** The reading of the ledger. */
export function createLedger(caller: Caller): LedgerLines {
  const list: LedgerLines['list'] = async (query, { signal } = {}) =>
    await runPage(caller, {
      type: 'ledger_line',
      operation: 'list',
      signal,
      input: validate(LedgerQuery, query),
      check: noIssues,
      send: async ({ adapter, ctx }, asked) =>
        await adapter.ledger?.list(ctx, asked),
      item: LedgerLine,
    });
  return {
    list,
    all: (query, options = {}) =>
      allItems(
        async cursor => await list(goOnWith(query, cursor), options),
        query.cursor,
        { logger: caller.services.logger, operation: 'ledger_line.list' },
      ),
  };
}
