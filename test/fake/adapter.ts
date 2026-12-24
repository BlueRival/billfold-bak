import { z } from 'zod';
import type {
  AdapterCapabilities,
  Adapter,
} from '../../src/contract/connector';
import type { CallContext } from '../../src/contract/context';
import type { HandlerOf, ObjectHandlers } from '../../src/contract/handlers';
import type {
  Classification,
  HttpRequest,
  HttpResponse,
} from '../../src/contract/http';
import { CompanyInfo } from '../../src/model/company';
import { AdapterId } from '../../src/model/credentials';
import { LedgerLine } from '../../src/model/journals';
import { RECORD_SCHEMAS } from '../../src/model/objects';
import type { RecordType } from '../../src/model/objects';
import { DeletedRecord } from '../../src/model/operations';
import type { Operation, Page } from '../../src/model/operations';
import { ok } from '../../src/model/result';
import type { Result } from '../../src/model/result';
import { decodeCursor, encodeCursor } from '../../src/runtime/cursor';
import { parseJson } from '../../src/runtime/text';
import { Row } from './rows';
import { toCamel, toSnake } from './server';
import type { Version } from './server';

export interface Product {
  readonly host: string;
  readonly version: Version;
  readonly capabilities: AdapterCapabilities;
  readonly operations: Readonly<
    Partial<Record<RecordType, readonly Operation[]>>
  >;
  readonly hasLedger: boolean;
}

type Asked = Pick<HttpRequest, 'method' | 'operation'> & {
  readonly path: string;
  readonly query?: Readonly<Record<string, string>>;
  readonly body?: object;
};

const ERRORS: Readonly<Record<string, Classification>> = {
  'E-401': { kind: 'error', code: 'auth_required' },
  'E-410': { kind: 'version_gone' },
  'E-MISSING': { kind: 'error', code: 'not_found' },
  'E-STALE': { kind: 'error', code: 'conflict' },
  'E-SAME_NAME': { kind: 'error', code: 'rejected', reason: 'duplicate_name' },
  'E-SAME_NUMBER': {
    kind: 'error',
    code: 'rejected',
    reason: 'duplicate_number',
  },
  'E-TOO_MUCH': { kind: 'error', code: 'rejected', reason: 'over_allocated' },
  'E-COUNTED': { kind: 'error', code: 'rejected', reason: 'other' },
  'E-NO_ACCOUNT': { kind: 'error', code: 'rejected', reason: 'other' },
  'E-BUSY': { kind: 'retry', reason: 'unavailable' },
};
const ErrorBody = z.object({ code: z.string() });

export function classify(response: HttpResponse): Classification {
  const { status, headers, bodyText } = response;
  if (status < 400) {
    return { kind: 'ok' };
  }
  if (status === 429) {
    const afterMs = Number(headers['retry-after'] ?? '1') * 1000;
    return { kind: 'retry', reason: 'rate_limited', afterMs };
  }
  const vendorCode = parseJson(bodyText, ErrorBody)?.data?.code ?? '';
  return ERRORS[vendorCode] ?? { kind: 'error', code: 'internal', vendorCode };
}

/** Reads an answer of either version through a schema of the unified model. */
const fromWire = <T>(schema: z.ZodType<T>): z.ZodType<T> =>
  z.preprocess(
    value => z.json().parse(JSON.parse(toCamel(JSON.stringify(value)))),
    schema,
  );

/** What one version of the API needs to send a request. */
class Wire {
  readonly #product: Product;

  constructor(product: Product) {
    this.#product = product;
  }

  async send<T>(
    ctx: CallContext,
    { method, operation, path, query = {}, body }: Asked,
    schema: z.ZodType<T>,
  ): Promise<Result<T>> {
    const { host, version } = this.#product;
    const request: HttpRequest = {
      method,
      operation,
      url: `${host}/${version}/${ctx.tenant.tenantId}/${path}`,
      query,
      retrySafe: method === 'GET',
      ...(body === undefined
        ? {}
        : { body: { kind: 'json', value: this.#toBody(body) } }),
    };
    const answer = await ctx.http.json(request, fromWire(schema));
    return answer.ok ? ok(answer.value.value) : answer;
  }

  async page<T>(
    ctx: CallContext,
    asked: Asked & { readonly cursor: string | undefined },
    item: z.ZodType<T>,
  ): Promise<Result<Page<T>>> {
    // The layout of the cursor differs, so one version cannot go on with the list of another.
    const v = this.#product.version === 'v1' ? 1 : 2;
    const layout = z.object({ v: z.literal(v), next: z.string() });
    const { cursor } = asked;
    const from =
      cursor === undefined ? ok({ next: '0' }) : decodeCursor(cursor, layout);
    if (!from.ok) {
      return from;
    }
    const query = { ...asked.query, after: from.value.next };
    const List = z.object({
      data: z.array(item).readonly(),
      next: z.string().optional(),
    });
    const answer = await this.send(ctx, { ...asked, query }, List);
    if (!answer.ok) {
      return answer;
    }
    const { data, next } = answer.value;
    return ok({
      items: data,
      ...(next === undefined ? {} : { nextCursor: encodeCursor({ v, next }) }),
    });
  }

  #toBody(body: object): Row {
    const text = JSON.stringify(body);
    const named = this.#product.version === 'v1' ? toSnake(text) : text;
    return Row.parse(JSON.parse(named));
  }
}

const sizeOf = (pageSize: number | undefined): { readonly limit?: string } =>
  pageSize === undefined ? {} : { limit: String(pageSize) };

const versionOf = (
  version: string | undefined,
): { readonly version?: string } => (version === undefined ? {} : { version });

/** Every operation on one type of record. */
function allOperations<K extends RecordType>(
  wire: Wire,
  type: K,
): Required<HandlerOf<K>> {
  const { read } = RECORD_SCHEMAS[type];
  const nameOf = (operation: Operation) => `${type}.${operation}`;
  return {
    list: async (ctx, { cursor, pageSize, modifiedSince, includeArchived }) =>
      await wire.page(
        ctx,
        {
          method: 'GET',
          operation: nameOf('list'),
          path: type,
          cursor,
          query: {
            ...sizeOf(pageSize),
            ...(modifiedSince === undefined ? {} : { since: modifiedSince }),
            archived: String(includeArchived ?? false),
          },
        },
        read,
      ),
    get: async (ctx, id) =>
      await wire.send(
        ctx,
        { method: 'GET', operation: nameOf('get'), path: `${type}/${id}` },
        read,
      ),
    create: async (ctx, body) =>
      await wire.send(
        ctx,
        {
          method: 'POST',
          operation: nameOf('create'),
          path: type,
          body: Row.parse(body),
        },
        read,
      ),
    update: async (ctx, id, body, { expectedVersion }) =>
      await wire.send(
        ctx,
        {
          method: 'PATCH',
          operation: nameOf('update'),
          path: `${type}/${id}`,
          query: versionOf(expectedVersion),
          body: Row.parse(body),
        },
        read,
      ),
    void: async (ctx, id, { expectedVersion }) =>
      await wire.send(
        ctx,
        {
          method: 'POST',
          operation: nameOf('void'),
          path: `${type}/${id}/void`,
          query: versionOf(expectedVersion),
        },
        read,
      ),
    delete: async (ctx, id, { expectedVersion }) => {
      const answer = await wire.send(
        ctx,
        {
          method: 'DELETE',
          operation: nameOf('delete'),
          path: `${type}/${id}`,
          query: versionOf(expectedVersion),
        },
        z.null(),
      );
      return answer.ok ? ok(undefined) : answer;
    },
    listDeleted: async (ctx, { since, cursor }) =>
      await wire.page(
        ctx,
        {
          method: 'GET',
          operation: nameOf('list_deleted'),
          path: `${type}/deleted`,
          cursor,
          query: { since },
        },
        DeletedRecord,
      ),
  };
}

/** The operations that the product has for this type of record. */
function handlerOf<K extends RecordType>(
  wire: Wire,
  { operations }: Product,
  type: K,
): HandlerOf<K> {
  const has: readonly Operation[] = operations[type] ?? [];
  const all = allOperations(wire, type);
  return {
    ...(has.includes('list') ? { list: all.list } : {}),
    ...(has.includes('get') ? { get: all.get } : {}),
    ...(has.includes('create') ? { create: all.create } : {}),
    ...(has.includes('update') ? { update: all.update } : {}),
    ...(has.includes('void') ? { void: all.void } : {}),
    ...(has.includes('delete') ? { delete: all.delete } : {}),
    ...(has.includes('list_deleted') ? { listDeleted: all.listDeleted } : {}),
  };
}

function handlersOf(wire: Wire, product: Product): ObjectHandlers {
  return {
    account: handlerOf(wire, product, 'account'),
    contact: handlerOf(wire, product, 'contact'),
    item: handlerOf(wire, product, 'item'),
    tax_rate: handlerOf(wire, product, 'tax_rate'),
    tracking_category: handlerOf(wire, product, 'tracking_category'),
    tracking_option: handlerOf(wire, product, 'tracking_option'),
    invoice: handlerOf(wire, product, 'invoice'),
    credit_note: handlerOf(wire, product, 'credit_note'),
    payment: handlerOf(wire, product, 'payment'),
    bill: handlerOf(wire, product, 'bill'),
    vendor_credit: handlerOf(wire, product, 'vendor_credit'),
    bill_payment: handlerOf(wire, product, 'bill_payment'),
    journal_entry: handlerOf(wire, product, 'journal_entry'),
  };
}

function ledgerOf(wire: Wire): Required<Pick<Adapter, 'ledger'>> {
  return {
    ledger: {
      list: async (ctx, { from, to, accountIds, pageSize, cursor }) =>
        await wire.page(
          ctx,
          {
            method: 'GET',
            operation: 'ledger_line.list',
            path: 'ledger',
            cursor,
            query: {
              from,
              to,
              ...sizeOf(pageSize),
              ...(accountIds === undefined
                ? {}
                : { accounts: accountIds.join(',') }),
            },
          },
          LedgerLine,
        ),
    },
  };
}

/** The adapter for one version of the API of one product. */
export function adapterOf(product: Product): Adapter {
  const wire = new Wire(product);
  const { version, capabilities, hasLedger } = product;
  return {
    id: AdapterId.parse(version),
    capabilities,
    limits: [],
    classify,
    company: {
      get: async ctx =>
        await wire.send(
          ctx,
          { method: 'GET', operation: 'company.get', path: 'company' },
          CompanyInfo,
        ),
    },
    objects: handlersOf(wire, product),
    ...(hasLedger ? ledgerOf(wire) : {}),
  };
}
