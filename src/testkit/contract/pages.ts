// Check 3 of the connector contract suite (.agents/connector-contract.md section 10.1): a list
// walks both of two pages and stops, and a cursor that comes back again ends the walk, unless the
// next cursor comes from the request.

import { z } from 'zod';
import type { Result } from '../../model/result';
import type { Issue } from '../../runtime/enforce';
import { answersOf, inTurn, pathOf, renewAnyway } from './answers';
import type { Subject } from './answers';
import { onHandle } from './drive';
import { isSuccess } from './fixtures';
import type { Case } from './fixtures';
import { operate, walk } from './operate';
import type { Listed, Outcome } from './operate';

interface ListCase extends Case {
  readonly object: Listed;
}

const isList = (one: Case): one is ListCase =>
  one.fixture.operation === 'list' &&
  one.object !== 'company' &&
  isSuccess(one.fixture.response.status);

const APage = z.looseObject({
  items: z.array(z.looseObject({})).readonly(),
  nextCursor: z.string().optional(),
});

/** The number of requests that one call of the list of a case sends. */
const turnsOf = ({ fixture }: Case): number => answersOf(fixture).length;

const valueOr = <T, F>(done: Result<T>, otherwise: F): T | F =>
  done.ok ? done.value : otherwise;

/** The page a list fixture maps to, when it maps to one. */
async function pageOf(subject: Subject, one: ListCase) {
  const listed = valueOr(
    await onHandle(
      { ...subject, answer: inTurn([one.fixture]), refresh: renewAnyway },
      async books => await operate(books, one.object, one.fixture),
    ),
    undefined,
  );
  return listed?.ok === true ? APage.safeParse(listed.value).data : undefined;
}

interface Walked {
  readonly outcomes: readonly Outcome[];
  readonly sent: number;
}

/** Walks the list of the case, answering the requests with the answers of `pages` in turn. */
async function walked(
  subject: Subject,
  one: ListCase,
  pages: readonly ListCase[],
): Promise<Walked> {
  const next = inTurn(pages.map(({ fixture }) => fixture));
  let sent = 0;
  const done = await onHandle(
    {
      ...subject,
      answer: () => {
        sent += 1;
        return next();
      },
      refresh: renewAnyway,
    },
    async books => await walk(books, one.object, one.fixture),
  );
  return { outcomes: valueOr(done, []), sent };
}

const endOf = (outcomes: readonly Outcome[]): string => {
  const last = outcomes.at(-1);
  return last === undefined || last.ok ? 'no error' : last.error.code;
};

interface Paged {
  readonly one: ListCase;
  readonly items: number;
  readonly more: boolean;
  /** Its fixture says that the page holds every record. */
  readonly complete: boolean;
}

/** Walks two pages: the items of both, after two requests, and nothing after them. */
async function twoPages(
  subject: Subject,
  first: Paged,
  last: Paged,
): Promise<readonly Issue[]> {
  const wanted = first.items + last.items;
  const requests = turnsOf(first.one) + turnsOf(last.one);
  const { outcomes, sent } = await walked(subject, first.one, [
    first.one,
    last.one,
  ]);
  const items = outcomes.filter(({ ok }) => ok).length;
  const end = endOf(outcomes);
  return items === wanted && sent === requests && end === 'no error'
    ? []
    : [
        {
          path: pathOf(first.one),
          message: `Over two pages it must give ${String(wanted)} items with ${String(requests)} requests and stop. It gives ${String(items)} items with ${String(sent)} requests, and ends with ${end}.`,
        },
      ];
}

/**
 * Answers the first two requests with the first page, so its next cursor comes back again and
 * the walk ends. A third request means the cursor changed though the answer did not; the last
 * page answers it, so the walk ends there and not at the page limit of core.
 */
async function sameCursor(
  subject: Subject,
  first: Paged,
  last: Paged,
): Promise<readonly Issue[]> {
  const requests = 2 * turnsOf(first.one);
  const { outcomes, sent } = await walked(subject, first.one, [
    first.one,
    first.one,
    last.one,
  ]);
  const end = endOf(outcomes);
  const message =
    sent > requests
      ? 'The next cursor changes on every request though the answer stays the same. If it comes from the request, say so with `cursorFromRequest` in the fixture.'
      : `When the next cursor comes back again, the walk must end with internal, and it ends with ${end}.`;
  return sent <= requests && end === 'internal'
    ? []
    : [{ path: pathOf(first.one), message }];
}

async function pagedOf(
  subject: Subject,
  cases: readonly Case[],
): Promise<readonly Paged[]> {
  const lists = cases.filter(
    (one): one is ListCase =>
      one.adapterId === subject.adapter.id && isList(one),
  );
  const paged = await Promise.all(
    lists.map(async one => ({ one, page: await pageOf(subject, one) })),
  );
  return paged.flatMap(({ one, page }) =>
    page === undefined
      ? []
      : [
          {
            one,
            items: page.items.length,
            more: page.nextCursor !== undefined,
            complete: one.fixture.complete === true,
          },
        ],
  );
}

/** Check 3 on one first page, with a last page of the same object. */
async function checkFirst(
  subject: Subject,
  paged: readonly Paged[],
  first: Paged,
): Promise<readonly Issue[]> {
  const last = paged.find(
    ({ one, more }) => !more && one.object === first.one.object,
  );
  return last === undefined
    ? [
        {
          path: pathOf(first.one),
          message:
            'Check 3 needs a list fixture of the same object whose page has no next cursor.',
        },
      ]
    : [
        ...(await twoPages(subject, first, last)),
        ...(first.one.fixture.cursorFromRequest === true
          ? []
          : await sameCursor(subject, first, last)),
      ];
}

/** Each object of the adapter with list fixtures, none of whose pages has a next cursor or holds every record. */
function unpaged(subject: Subject, paged: readonly Paged[]): readonly Issue[] {
  const objects = new Set(paged.map(({ one }) => one.object));
  const firsts = new Set(
    paged
      .filter(({ more, complete }) => more || complete)
      .map(({ one }) => one.object),
  );
  return [...objects]
    .filter(object => !firsts.has(object))
    .map(object => ({
      path: `fixtures/${subject.adapter.id}/${object}`,
      message:
        'No `list` fixture has a page with a next cursor, which check 3 needs.',
    }));
}

/** Walks each list fixture with a next cursor, with a last page of the same object. */
export async function checkPages(
  subject: Subject,
  cases: readonly Case[],
): Promise<readonly Issue[]> {
  const paged = await pagedOf(subject, cases);
  const found = await Promise.all(
    paged
      .filter(({ more }) => more)
      .map(async first => await checkFirst(subject, paged, first)),
  );
  const cut = paged
    .filter(({ more, complete }) => more && complete)
    .map(({ one }) => ({
      path: pathOf(one),
      message: 'A page that holds every record has no next cursor.',
    }));
  return [...unpaged(subject, paged), ...cut, ...found.flat()];
}
