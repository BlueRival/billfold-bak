import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Adapter } from '../../../src/contract/connector';
import type { CallContext } from '../../../src/contract/context';
import type { ReportHandlers } from '../../../src/contract/native-reports';
import { createError } from '../../../src/model/errors';
import { LocalDate, RemoteId } from '../../../src/model/primitives';
import { err, ok } from '../../../src/model/result';
import type { Call, Caller } from '../../../src/runtime/call';
import { capabilitiesOf } from '../../../src/runtime/capabilities';
import { createNativeReader } from '../../../src/runtime/native-reports';
import { resolveServices } from '../../../src/runtime/services';
import { FakeClock } from '../../../src/testkit/clock';
import { mockLogger } from '../../../src/testkit/logger';
import { fakeAdapter } from './fake-connector';

const NO_CONTEXT = z.custom<CallContext>(() => true).parse({});
const bank = RemoteId.parse('bank');
const end = LocalDate.parse('2026-12-31');
const start = LocalDate.parse('2026-01-01');
const day = { asOf: end, basis: 'accrual' } as const;
const period = {
  from: LocalDate.parse('2026-01-01'),
  to: end,
  basis: 'cash',
} as const;

/** The reader over a mock of the caller, which goes straight to the adapter. */
function setup(reports?: ReportHandlers) {
  const operations: string[] = [];
  const logger = mockLogger();
  const adapter: Adapter = fakeAdapter(
    reports === undefined ? {} : { reports },
  );
  const capabilities = capabilitiesOf(adapter);
  const caller: Caller = {
    capabilities,
    services: resolveServices({ logger, clock: new FakeClock() }),
    run: async <T>(call: Call<T>) => {
      operations.push(call.operation);
      const planned = call.plan(capabilities);
      return planned.ok
        ? await planned.value.work({
            ctx: NO_CONTEXT,
            adapter,
            wrap: text => text,
          })
        : planned;
    },
  };
  return { operations, logger, native: createNativeReader(caller) };
}

describe('the reports an adapter reads from its vendor', () => {
  it('gives undefined, and calls nothing, when the adapter has no handler', async () => {
    const { native, operations } = setup();
    expect(
      await native.trial_balance({
        kind: 'trial_balance',
        ...day,
        fiscalYearStart: start,
      }),
    ).toEqual(ok(undefined));
    expect(operations).toEqual(['report.trial_balance']);
  });

  it('passes the request to the handler and gives what it says, checked', async () => {
    const asked: object[] = [];
    const { native } = setup({
      profit_and_loss: async (_ctx, request) => {
        asked.push(request);
        return await Promise.resolve(
          ok({ balances: [{ accountId: bank, balance: -500 }] }),
        );
      },
      balance_sheet: async () =>
        await Promise.resolve(
          ok({ balances: [], retainedEarnings: 1, currentYearEarnings: 2 }),
        ),
    });
    const request = { kind: 'profit_and_loss', ...period } as const;
    expect(await native.profit_and_loss(request)).toEqual(
      ok({ balances: [{ accountId: 'bank', balance: -500 }] }),
    );
    expect(asked).toEqual([request]);
    const sheet = await native.balance_sheet({
      kind: 'balance_sheet',
      ...day,
      fiscalYearStart: start,
    });
    expect(sheet.ok && sheet.value?.currentYearEarnings).toBe(2);
  });

  it('reads the aged reports, checked', async () => {
    const asked: object[] = [];
    const { native } = setup({
      aged_receivables: async (_ctx, request) => {
        asked.push(request);
        return await Promise.resolve(
          ok({ contacts: [{ contactId: bank, amounts: [1, 2, 3, 4, 5] }] }),
        );
      },
      aged_payables: async () =>
        await Promise.resolve(
          ok({ contacts: [{ contactId: bank, amounts: [0.5] }] }),
        ),
    });
    const request = { kind: 'aged_receivables', asOf: end } as const;
    expect(await native.aged_receivables(request)).toEqual(
      ok({ contacts: [{ contactId: 'bank', amounts: [1, 2, 3, 4, 5] }] }),
    );
    expect(asked).toEqual([request]);
    const payables = await native.aged_payables({
      kind: 'aged_payables',
      asOf: end,
    });
    expect(payables.ok || payables.error.code).toBe('response_invalid');
  });

  it('refuses an answer that does not fit the schema, and logs where', async () => {
    const { native, logger } = setup({
      trial_balance: async () =>
        await Promise.resolve(
          ok({ balances: [{ accountId: bank, balance: 0.5 }] }),
        ),
    });
    const result = await native.trial_balance({
      kind: 'trial_balance',
      ...day,
      fiscalYearStart: start,
    });
    expect(result.ok || result.error.code).toBe('response_invalid');
    expect(logger.entries.map(entry => entry.event)).toEqual([
      'answer_invalid',
    ]);
  });

  it('gives back the failure of the handler', async () => {
    const { native } = setup({
      balance_sheet: async () =>
        await Promise.resolve(err(createError('rate_limited'))),
    });
    const result = await native.balance_sheet({
      kind: 'balance_sheet',
      ...day,
      fiscalYearStart: start,
    });
    expect(result.ok || result.error.code).toBe('rate_limited');
  });
});
