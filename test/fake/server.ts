import { z } from 'zod';
import type { RecordType } from '../../src/model/objects';
import { ObjectType } from '../../src/model/operations';
import type { Reply, SentRequest } from '../../src/testkit/fetch';
import type { FakeBooks, Refusal } from './books';
import { ledgerOf, omit, Row } from './rows';
import type { Kept } from './rows';

export type Version = 'v1' | 'v2';

const RecordName = ObjectType.exclude(['ledger_line']);
const NAMES = /"([A-Za-z][A-Za-z0-9_]*)":/g;

/** Names every field of a JSON text the way the first version does: `due_date`. */
export const toSnake = (text: string): string =>
  text.replace(NAMES, name =>
    name.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`),
  );

/** Names every field of a JSON text the way the second version does: `dueDate`. */
export const toCamel = (text: string): string =>
  text.replace(NAMES, name =>
    name.replace(/_([a-z])/g, (_all, letter: string) => letter.toUpperCase()),
  );

const STATUSES: Readonly<Record<Refusal, number>> = {
  MISSING: 404,
  STALE: 409,
  SAME_NAME: 422,
  SAME_NUMBER: 422,
  TOO_MUCH: 422,
  COUNTED: 422,
  NO_ACCOUNT: 422,
};

const refuse = (status: number, code: string): Reply => ({
  status,
  body: { code: `E-${code}`, text: 'Fake Books says no' },
});

const isRefusal = (answer: Kept | Refusal): answer is Refusal =>
  typeof answer === 'string';

/** One request, taken apart. */
interface Asked {
  readonly method: string;
  readonly parts: readonly string[];
  readonly query: Readonly<Record<string, string>>;
  readonly body: string;
}

/** A request for one type of record. */
interface AskedFor extends Asked {
  readonly type: RecordType;
  readonly id: string;
  readonly action: string | undefined;
}

export interface ServerSetup {
  readonly books: FakeBooks;
  readonly company: Row & { readonly tenantId: string };
  /** The fields that this product does not have. */
  readonly hidden?: readonly string[];
}

function askedOf({ method, url, body }: SentRequest): Asked {
  const { pathname, searchParams } = new URL(url);
  const [, ...parts] = pathname.split('/');
  return { method, parts, query: Object.fromEntries(searchParams), body };
}

function pageOf(
  rows: readonly Row[],
  { after = '0', limit = '100' }: Readonly<Record<string, string>>,
): Reply {
  const start = Number(after);
  const end = start + Number(limit);
  const data = rows.slice(start, end);
  return {
    body: { data, ...(end < rows.length ? { next: String(end) } : {}) },
  };
}

/** An accounting system that answers two versions of its API from the same books. */
export class FakeServer {
  readonly books: FakeBooks;
  readonly #setup: ServerSetup;
  #served: readonly Version[] = ['v2', 'v1'];
  #tokens = 0;

  constructor(setup: ServerSetup) {
    this.books = setup.books;
    this.#setup = setup;
  }

  /** Answers these versions, and says that any other one has ended. */
  serve(versions: readonly Version[]): void {
    this.#served = versions;
  }

  /** Makes every access token so far invalid. */
  endTokens(): void {
    this.#tokens += 1;
  }

  readonly answer = (request: SentRequest): Reply => {
    const asked = askedOf(request);
    const [first] = asked.parts;
    if (first === 'oauth') {
      return this.#signIn();
    }
    const token = request.headers['authorization'];
    if (token !== `Bearer access-${String(this.#tokens)}`) {
      return refuse(401, '401');
    }
    return first === 'companies'
      ? this.#listCompanies()
      : this.#answerVersion(asked);
  };

  #signIn(): Reply {
    this.#tokens += 1;
    const count = String(this.#tokens);
    const body = { access: `access-${count}`, refresh: `refresh-${count}` };
    return { body: { ...body, seconds: 3600 } };
  }

  #listCompanies(): Reply {
    const { tenantId, name = '' } = this.#setup.company;
    return { body: [{ tenantId, name, versions: this.#served }] };
  }

  #answerVersion(asked: Asked): Reply {
    const [name, company] = asked.parts;
    const version = this.#served.find(one => one === name);
    if (version === undefined) {
      return refuse(410, '410');
    }
    if (company !== this.#setup.company.tenantId) {
      return refuse(404, 'MISSING');
    }
    const body = toCamel(asked.body);
    const { body: given = null, ...reply } = this.#route({ ...asked, body });
    const text = JSON.stringify(given);
    return { ...reply, body: version === 'v1' ? toSnake(text) : text };
  }

  #route(asked: Asked): Reply {
    const [, , what, id = '', action] = asked.parts;
    if (what === 'company') {
      return { body: this.#setup.company };
    }
    if (what === 'ledger') {
      return this.#listLedger(asked);
    }
    const type = RecordName.parse(what);
    const one = { ...asked, type, id, action };
    return asked.method === 'GET' ? this.#read(one) : this.#write(one);
  }

  #read({ type, id, query }: AskedFor): Reply {
    if (id === '') {
      return pageOf(this.#list(type, query), query);
    }
    if (id === 'deleted') {
      const { since = '' } = query;
      const gone = this.books.deleted
        .filter(one => one.type === type && one.deletedAt >= since)
        .map(one => ({ id: one.id, deletedAt: one.deletedAt }));
      return pageOf(gone, query);
    }
    const found = this.books.find({ type, id });
    return found === undefined
      ? refuse(404, 'MISSING')
      : { body: this.#show(found) };
  }

  #write({ method, type, id, action, query, body }: AskedFor): Reply {
    const target = { type, id, version: query['version'] };
    if (method === 'DELETE') {
      const refusal = this.books.delete(target);
      return refusal === undefined ? {} : this.#change(refusal);
    }
    if (action === 'void') {
      return this.#change(this.books.void(target));
    }
    const fields = Row.parse(JSON.parse(body));
    return method === 'PATCH'
      ? this.#change(this.books.update(target, fields))
      : this.#change(this.books.create(type, fields));
  }

  #change(answer: Kept | Refusal): Reply {
    return isRefusal(answer)
      ? refuse(STATUSES[answer], answer)
      : { body: this.#show(answer) };
  }

  #list(
    type: RecordType,
    { since = '', archived }: Readonly<Record<string, string>>,
  ): readonly Row[] {
    return this.books
      .list(type)
      .filter(({ updatedAt }) => updatedAt >= since)
      .filter(({ state }) => archived === 'true' || state !== 'archived')
      .map(one => this.#show(one));
  }

  #listLedger({ query }: Asked): Reply {
    const { from = '', to = '', accounts } = query;
    const lines = ledgerOf(this.books.all).filter(({ date, accountId }) => {
      const day = z.string().parse(date);
      const account = z.string().parse(accountId);
      const isAsked = accounts?.split(',').includes(account) ?? true;
      return day >= from && day <= to && isAsked;
    });
    return pageOf(lines, query);
  }

  #show(one: Kept): Row {
    const { hidden = [] } = this.#setup;
    return hidden.reduce(omit, this.books.show(one));
  }
}
