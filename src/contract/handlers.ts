import type { CompanyInfo } from '../model/company';
import type { LedgerLine } from '../model/journals';
import type { CreateOf, ReadOf, RecordType, UpdateOf } from '../model/objects';
import type {
  DeletedRecord,
  LedgerQuery,
  ListQuery,
  Page,
  UpdateOptions,
} from '../model/operations';
import type { Instant, RemoteId } from '../model/primitives';
import type { Result } from '../model/result';
import type { CallContext } from './context';

export interface DeletedQuery {
  readonly since: Instant;
  readonly cursor?: string;
}

/**
 * What a connector can do with one type of record. A method that is absent says that the vendor
 * cannot do it. The input is checked before a method is called, and what it returns after.
 */
export interface ObjectHandler<R, C, U> {
  list?(ctx: CallContext, query: ListQuery): Promise<Result<Page<R>>>;
  get?(ctx: CallContext, id: RemoteId): Promise<Result<R>>;
  create?(ctx: CallContext, input: C): Promise<Result<R>>;
  update?(
    ctx: CallContext,
    id: RemoteId,
    changes: U,
    options: UpdateOptions,
  ): Promise<Result<R>>;
  void?(
    ctx: CallContext,
    id: RemoteId,
    options: UpdateOptions,
  ): Promise<Result<R>>;
  delete?(
    ctx: CallContext,
    id: RemoteId,
    options: UpdateOptions,
  ): Promise<Result<void>>;
  listDeleted?(
    ctx: CallContext,
    query: DeletedQuery,
  ): Promise<Result<Page<DeletedRecord>>>;
}

export type HandlerOf<K extends RecordType> = ObjectHandler<
  ReadOf<K>,
  CreateOf<K>,
  UpdateOf<K>
>;

export type ObjectHandlers = { readonly [K in RecordType]?: HandlerOf<K> };

export interface CompanyHandler {
  get(ctx: CallContext): Promise<Result<CompanyInfo>>;
}

/** Reads every debit and credit of the books. */
export interface LedgerHandler {
  list(ctx: CallContext, query: LedgerQuery): Promise<Result<Page<LedgerLine>>>;
}
