import type { z } from 'zod';
import type { Adapter } from '../contract/connector';
import type { CallContext } from '../contract/context';
import { NATIVE_REPORT } from '../contract/native-reports';
import { ok } from '../model/result';
import type { Result } from '../model/result';
import type { Caller } from './call';
import type { NativeReader } from './reports';
import { validateAnswer } from './validate';

// Reads the reports that the adapter serving the company reads from its vendor
// (connector-contract.md section 5).

interface Read<T, I, R> {
  readonly operation: string;
  readonly schema: z.ZodType<T, I>;
  readonly request: R;
  /** The adapter's handler for the report, if it has one. */
  readonly pick: (
    adapter: Adapter,
  ) => ((ctx: CallContext, request: R) => Promise<Result<I>>) | undefined;
}

/** What the adapter's handler gives, checked, or `undefined` when it has none. */
async function readNative<T, I, R>(
  caller: Caller,
  { operation, schema, request, pick }: Read<T, I, R>,
): Promise<Result<T | undefined>> {
  const { logger } = caller.services;
  return await caller.run({
    operation,
    signal: undefined,
    plan: () =>
      ok({
        work: async ({ adapter, ctx }) => {
          const handler = pick(adapter);
          if (handler === undefined) {
            return ok(undefined);
          }
          const answer = await handler(ctx, request);
          return answer.ok
            ? validateAnswer(schema, answer.value, { logger, operation })
            : answer;
        },
      }),
  });
}

type Statements = Pick<
  NativeReader,
  'trial_balance' | 'profit_and_loss' | 'balance_sheet'
>;

/** The statements, as the vendor makes them. */
function statementsOf(caller: Caller): Statements {
  return {
    trial_balance: async request =>
      await readNative(caller, {
        operation: 'report.trial_balance',
        schema: NATIVE_REPORT.trial_balance,
        request,
        pick: adapter => adapter.reports?.trial_balance,
      }),
    profit_and_loss: async request =>
      await readNative(caller, {
        operation: 'report.profit_and_loss',
        schema: NATIVE_REPORT.profit_and_loss,
        request,
        pick: adapter => adapter.reports?.profit_and_loss,
      }),
    balance_sheet: async request =>
      await readNative(caller, {
        operation: 'report.balance_sheet',
        schema: NATIVE_REPORT.balance_sheet,
        request,
        pick: adapter => adapter.reports?.balance_sheet,
      }),
  };
}

type Agings = Pick<NativeReader, 'aged_receivables' | 'aged_payables'>;

/** The aged reports, as the vendor makes them. */
function agingsOf(caller: Caller): Agings {
  return {
    aged_receivables: async request =>
      await readNative(caller, {
        operation: 'report.aged_receivables',
        schema: NATIVE_REPORT.aged_receivables,
        request,
        pick: adapter => adapter.reports?.aged_receivables,
      }),
    aged_payables: async request =>
      await readNative(caller, {
        operation: 'report.aged_payables',
        schema: NATIVE_REPORT.aged_payables,
        request,
        pick: adapter => adapter.reports?.aged_payables,
      }),
  };
}

export function createNativeReader(caller: Caller): NativeReader {
  return { ...statementsOf(caller), ...agingsOf(caller) };
}
