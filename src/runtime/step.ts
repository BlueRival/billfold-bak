import type { z } from 'zod';
import type { Logger } from '../contract/logger';
import { createError } from '../model/errors';
import type {
  Capabilities,
  ObjectCapabilities,
  ObjectType,
  Operation,
  Page,
} from '../model/operations';
import { page } from '../model/operations';
import { err, ok } from '../model/result';
import type { Result } from '../model/result';
import type { Caller, Place } from './call';
import type { Issue } from './enforce';
import { validateAnswer } from './validate';

/** One operation on one type of record. `I` is its checked input. */
export interface Step<I, T> {
  readonly type: ObjectType;
  readonly operation: Operation;
  readonly input: Result<I>;
  /** The cursor that the host gave. */
  readonly cursor?: string | undefined;
  /** The signal of the host. */
  readonly signal?: AbortSignal | undefined;
  /** What the connection cannot do with this input. */
  check(input: I, can: ObjectCapabilities, all: Capabilities): readonly Issue[];
  /** Finds what can only be known after something is read from the books. */
  look?(input: I, all: Capabilities): Promise<Result<readonly Issue[]>>;
  /** Nothing when the adapter has no handler for it. */
  send(place: Place, input: I): Promise<Result<T> | undefined>;
  /** Checks the answer, and makes of it what the host gets. */
  answer(place: Place): z.ZodType<T>;
}

type Paged = { readonly cursor?: string };

/** A step that reads one page. */
export interface PageStep<Q extends Paged, T> extends Pick<
  Step<Q, Page<T>>,
  'type' | 'operation' | 'input' | 'check' | 'send' | 'signal'
> {
  readonly item: z.ZodType<T>;
}

/** What each part of the work on a step needs to know. */
interface Told {
  readonly all: Capabilities;
  readonly logger: Logger;
  readonly operation: string;
}

/** Gives the value back when there is nothing that the connection cannot do with it. */
function refuseFor<T>(issues: readonly Issue[], value: T): Result<T> {
  return issues.length === 0
    ? ok(value)
    : err(createError('unsupported', { issues }));
}

/** Checks the operation, then its input, then what the input asks for. */
function permit<I, T>(step: Step<I, T>, all: Capabilities): Result<I> {
  const { input } = step;
  const can = all.objects[step.type];
  if (can?.operations.includes(step.operation) !== true) {
    return err(createError('unsupported'));
  }
  return input.ok
    ? refuseFor(step.check(input.value, can, all), input.value)
    : input;
}

async function send<I, T>(
  step: Step<I, T>,
  place: Place,
  input: I,
): Promise<Result<T>> {
  // A cursor can lead to an adapter that does less than the one that serves the company now.
  return (await step.send(place, input)) ?? err(createError('unsupported'));
}

async function work<I, T>(
  step: Step<I, T>,
  { place, input }: { readonly place: Place; readonly input: I },
  { all, ...told }: Told,
): Promise<Result<T>> {
  const found = (await step.look?.(input, all)) ?? ok([]);
  const allowed = found.ok ? refuseFor(found.value, input) : found;
  const answer = allowed.ok ? await send(step, place, input) : allowed;
  return answer.ok
    ? validateAnswer(step.answer(place), answer.value, told)
    : answer;
}

/** Checks a step, sends it, and checks the answer. */
export async function runStep<I, T>(
  caller: Caller,
  step: Step<I, T>,
): Promise<Result<T>> {
  const operation = `${step.type}.${step.operation}`;
  const { logger } = caller.services;
  return await caller.run({
    operation,
    signal: step.signal,
    plan: all => {
      const input = permit(step, all);
      return input.ok
        ? ok({
            work: async place =>
              await work(
                step,
                { place, input: input.value },
                { all, logger, operation },
              ),
            ...(step.cursor === undefined ? {} : { cursor: step.cursor }),
          })
        : input;
    },
  });
}

function wrapPage<T>({ items, nextCursor }: Page<T>, { wrap }: Place): Page<T> {
  return nextCursor === undefined
    ? { items }
    : { items, nextCursor: wrap(nextCursor) };
}

/** Reads one page. The connector and the host each see a cursor of their own. */
export async function runPage<Q extends Paged, T>(
  caller: Caller,
  { item, ...step }: PageStep<Q, T>,
): Promise<Result<Page<T>>> {
  const { input } = step;
  return await runStep(caller, {
    ...step,
    cursor: input.ok ? input.value.cursor : undefined,
    send: async (place, query) => {
      const { cursor } = place;
      const asked = cursor === undefined ? query : { ...query, cursor };
      return await step.send(place, asked);
    },
    answer: place => page(item).transform(found => wrapPage(found, place)),
  });
}
