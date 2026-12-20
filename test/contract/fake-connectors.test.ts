import { describe, expect, it } from 'vitest';
import { checkConnector } from '../../src/runtime/check-connector';
import { checkConfigure } from '../../src/testkit/contract/configure';
import { fullBooks, smallBooks } from '../fake/connectors';
import { unwrap } from '../fake/host';

async function collect<T>(items: AsyncIterable<T>): Promise<readonly T[]> {
  const found: T[] = [];
  for await (const item of items) {
    found.push(item);
  }
  return found;
}

/** One line of a journal entry. */
const side = (accountId: string, which: 'debit' | 'credit') => ({
  accountId,
  side: which,
  amount: 2500,
  tracking: [],
});

describe('the fake accounting systems', () => {
  it.each([
    ['full', fullBooks],
    ['small', smallBooks],
  ])('describe themselves without a fault: %s', (_name, make) => {
    const { connector, options } = make().target;
    expect(checkConnector(connector, options)).toEqual([]);
    expect(checkConfigure(connector, options)).toEqual([]);
  });

  it('keep what is written, and work out the rest', async () => {
    const { clock, host, ids } = fullBooks();
    const books = await clock.run(host.open());
    const contact = unwrap(
      await books.contacts.create({
        name: 'Ada',
        isCustomer: true,
        isVendor: false,
        addresses: [{ kind: 'billing', postalCode: '80104' }],
      }),
    );
    const line = { amount: 1000, taxAmount: 80, tracking: [] };
    const invoice = unwrap(
      await books.invoices.create({
        contactId: contact.id,
        issueDate: '2026-01-05',
        currency: 'USD',
        taxMode: 'exclusive',
        lines: [{ ...line, accountId: ids.income }],
        post: true,
      }),
    );
    expect(invoice).toMatchObject({
      status: 'open',
      subtotal: 1000,
      taxTotal: 80,
      total: 1080,
      balance: 1080,
      lines: [line],
    });
    const payment = {
      contactId: contact.id,
      date: '2026-01-06',
      currency: 'USD',
      amount: 2000,
      allocations: [
        { documentType: 'invoice', documentId: invoice.id, amount: 1080 },
      ],
    } as const;
    expect(unwrap(await books.payments.create(payment)).unallocated).toBe(920);
    expect(unwrap(await books.invoices.get(invoice.id))).toMatchObject({
      status: 'closed',
      balance: 0,
    });
    expect(await books.payments.create(payment)).toMatchObject({
      error: { code: 'rejected', reason: 'over_allocated' },
    });
  });

  it('compute the reports from what was posted', async () => {
    const { clock, host, ids } = fullBooks();
    const books = await clock.run(host.open());
    const contact = unwrap(
      await books.contacts.create({
        name: 'Ada',
        isCustomer: true,
        isVendor: false,
        addresses: [],
      }),
    );
    unwrap(
      await books.invoices.create({
        contactId: contact.id,
        issueDate: '2025-12-01',
        dueDate: '2025-12-15',
        currency: 'USD',
        taxMode: 'none',
        lines: [
          { amount: 1000, taxAmount: 0, tracking: [], accountId: ids.income },
        ],
        post: true,
      }),
    );
    unwrap(
      await books.journalEntries.create({
        date: '2025-12-20',
        currency: 'USD',
        lines: [side(ids.bank, 'debit'), side(ids.income, 'credit')],
        post: true,
      }),
    );
    const trial = unwrap(
      await books.reports.trialBalance({
        asOf: '2026-01-01',
        basis: 'accrual',
      }),
    );
    expect([trial.totalDebit, trial.totalCredit]).toEqual([2500, 2500]);
    const aged = unwrap(
      await books.reports.agedReceivables({ asOf: '2026-01-01' }),
    );
    expect(aged.contacts).toEqual([
      {
        contactId: contact.id,
        contactName: 'Ada',
        amounts: [0, 1000, 0, 0, 0],
        total: 1000,
      },
    ]);
  });

  it('move a company to the newer version when the old one ends', async () => {
    const { clock, host, server, ids, target } = fullBooks();
    server.serve(['v1']);
    const books = await clock.run(host.open());
    const before = unwrap(await books.accounts.get(ids.income));
    const first = unwrap(await books.accounts.list({ pageSize: 1 }));
    server.serve(['v2']);
    expect(unwrap(await books.accounts.get(ids.income))).toEqual(before);
    expect(
      await books.accounts.list({ cursor: first.nextCursor ?? '' }),
    ).toMatchObject({ error: { code: 'cursor_expired' } });
    const later = await clock.run(host.open());
    expect(unwrap(await later.accounts.get(ids.income))).toEqual(before);
    expect(target.logger.entries.map(({ event }) => event)).not.toContain(
      'answer_invalid',
    );
  });

  it('list page by page, and leave out what is archived', async () => {
    const { clock, host, ids } = fullBooks();
    const { accounts } = await clock.run(host.open());
    const all = (await collect(accounts.all({ pageSize: 2 }))).map(
      one => unwrap(one).id,
    );
    expect(new Set(all).size).toBe(all.length);
    expect(all).toContain(ids.income);
    expect(all).not.toContain(ids.archived);
    const more = await collect(accounts.all({ includeArchived: true }));
    expect(more).toHaveLength(all.length + 1);
  });
});
