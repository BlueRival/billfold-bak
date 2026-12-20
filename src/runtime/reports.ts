import type { z } from 'zod';
import type { Clock } from '../contract/clock';
import type { CompanyInfo } from '../model/company';
import { createError } from '../model/errors';
import type { Capabilities } from '../model/operations';
import { LocalDate } from '../model/primitives';
import type { RemoteId } from '../model/primitives';
import { ReportRequest } from '../model/reports';
import type {
  AgedReport,
  BalanceSheet,
  GeneralLedger,
  ProfitAndLoss,
  ReportBasis,
  ReportKind,
  TrialBalance,
} from '../model/reports';
import { err, ok } from '../model/result';
import type { Result } from '../model/result';
import { agedReport } from '../reports/aging';
import { balanceSheet } from '../reports/balance-sheet';
import { generalLedger } from '../reports/general-ledger';
import { ledgerOf } from '../reports/ledger';
import type { Ledger } from '../reports/ledger';
import { profitAndLoss } from '../reports/profit-and-loss';
import { trialBalance } from '../reports/trial-balance';
import type { LedgerLines, Records } from './records';
import { validate } from './validate';

// The reports of a connection (architecture.md sections 3.4 and 6). Version 1 computes every
// report on the accrual basis from the records of the connection.

type Input = z.input<typeof ReportRequest>;
type Asked<K extends ReportKind> = Omit<Extract<Input, { kind: K }>, 'kind'>;

const [PL, SHEET, TRIAL, GL, RECEIVABLES, PAYABLES] = ReportRequest.options;

/** The financial reports of one company. A report the connection cannot make gives `unsupported`. */
export interface Reports {
  trialBalance(request: Asked<'trial_balance'>): Promise<Result<TrialBalance>>;
  profitAndLoss(
    request: Asked<'profit_and_loss'>,
  ): Promise<Result<ProfitAndLoss>>;
  balanceSheet(request: Asked<'balance_sheet'>): Promise<Result<BalanceSheet>>;
  generalLedger(
    request: Asked<'general_ledger'>,
  ): Promise<Result<GeneralLedger>>;
  agedReceivables(
    request: Asked<'aged_receivables'>,
  ): Promise<Result<AgedReport>>;
  agedPayables(request: Asked<'aged_payables'>): Promise<Result<AgedReport>>;
}

/** The records a report is computed from. */
export interface ReportSources {
  readonly company: () => Promise<Result<CompanyInfo>>;
  readonly accounts: Pick<Records<'account'>, 'all'>;
  readonly contacts: Pick<Records<'contact'>, 'all'>;
  readonly invoices: Pick<Records<'invoice'>, 'all'>;
  readonly bills: Pick<Records<'bill'>, 'all'>;
  readonly ledgerLines: Pick<LedgerLines, 'all'>;
}

export interface ReportSettings {
  readonly capabilities: Capabilities;
  readonly clock: Clock;
}

/** The first day a ledger is read from when a report needs every line before a day. */
const EARLIEST = LocalDate.parse('1900-01-01');

/** The one basis that version 1 computes. */
const COMPUTED: ReportBasis = 'accrual';

/** Every item, or the first failure. */
async function collect<T>(
  items: AsyncGenerator<Result<T>, void, undefined>,
): Promise<Result<readonly T[]>> {
  const found: T[] = [];
  for await (const item of items) {
    if (!item.ok) {
      return item;
    }
    found.push(item.value);
  }
  return ok(found);
}

/** The request, checked, when the connection can compute it. */
function permit<
  T extends { readonly kind: ReportKind; readonly basis?: ReportBasis },
  I,
>(schema: z.ZodType<T, I>, asked: I, capabilities: Capabilities): Result<T> {
  const checked = validate(schema, asked);
  if (!checked.ok) {
    return checked;
  }
  const { kind, basis = COMPUTED } = checked.value;
  const listed = capabilities.reports[kind]?.basis ?? [];
  return basis === COMPUTED && listed.includes(basis)
    ? checked
    : err(createError('unsupported'));
}

/** The chart and the lines from `from` to `to`, grouped by account. */
async function readLedger(
  sources: ReportSources,
  { from, to }: { readonly from: LocalDate; readonly to: LocalDate },
): Promise<Result<Ledger>> {
  const company = await sources.company();
  if (!company.ok) {
    return company;
  }
  const accounts = await collect(
    sources.accounts.all({ includeArchived: true }),
  );
  if (!accounts.ok) {
    return accounts;
  }
  const lines = await collect(sources.ledgerLines.all({ from, to }));
  return lines.ok
    ? ledgerOf({
        company: company.value,
        accounts: accounts.value,
        lines: lines.value,
      })
    : lines;
}

/** Checks the request, reads the ledger it needs, and computes the report from it. */
async function fromLedger<
  T extends { readonly kind: ReportKind; readonly basis?: ReportBasis },
  I,
  R,
>(
  { sources, settings }: Context,
  asked: { readonly schema: z.ZodType<T, I>; readonly value: I },
  plan: {
    readonly period: (request: T) => {
      readonly from: LocalDate;
      readonly to: LocalDate;
    };
    readonly compute: (ledger: Ledger, request: T) => R;
  },
): Promise<Result<R>> {
  const request = permit(asked.schema, asked.value, settings.capabilities);
  if (!request.ok) {
    return request;
  }
  const ledger = await readLedger(sources, plan.period(request.value));
  return ledger.ok ? ok(plan.compute(ledger.value, request.value)) : ledger;
}

interface Context {
  readonly sources: ReportSources;
  readonly settings: ReportSettings;
}

/** Today in the time zone of the company, or in UTC when it has none that is known. */
function today(company: CompanyInfo, clock: Clock): string {
  const zone = company.timeZone ?? 'UTC';
  const known = Intl.supportedValuesOf('timeZone').includes(zone);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: known ? zone : 'UTC',
  }).format(clock.now());
}

/** The names of all contacts, archived ones too. */
async function namesOf(
  sources: ReportSources,
): Promise<Result<ReadonlyMap<RemoteId, string>>> {
  const contacts = await collect(
    sources.contacts.all({ includeArchived: true }),
  );
  return contacts.ok
    ? ok(new Map(contacts.value.map(({ id, name }) => [id, name])))
    : contacts;
}

type Documents = ReportSources['invoices'] | ReportSources['bills'];

/** The company, when `asOf` is its today. Another day gives `unsupported` in version 1. */
async function companyToday(
  { sources, settings }: Context,
  asOf: LocalDate,
): Promise<Result<CompanyInfo>> {
  const company = await sources.company();
  return !company.ok || asOf === today(company.value, settings.clock)
    ? company
    : err(createError('unsupported'));
}

/** Ages the open documents as of today. */
async function aged(
  context: Context,
  request: Result<{
    readonly kind: AgedReport['kind'];
    readonly asOf: LocalDate;
  }>,
  documents: Documents,
): Promise<Result<AgedReport>> {
  if (!request.ok) {
    return request;
  }
  const company = await companyToday(context, request.value.asOf);
  if (!company.ok) {
    return company;
  }
  const found = await collect(documents.all());
  if (!found.ok) {
    return found;
  }
  const names = await namesOf(context.sources);
  return names.ok
    ? agedReport({
        ...request.value,
        currency: company.value.homeCurrency,
        documents: found.value,
        names: names.value,
      })
    : names;
}

const untilAsOf = ({ asOf }: { readonly asOf: LocalDate }) => ({
  from: EARLIEST,
  to: asOf,
});

const inPeriod = ({
  from,
  to,
}: {
  readonly from: LocalDate;
  readonly to: LocalDate;
}) => ({
  from,
  to,
});

const untilTo = ({ to }: { readonly to: LocalDate }) => ({
  from: EARLIEST,
  to,
});

/** The reports of the balances on one day. */
function dayReports(
  context: Context,
): Pick<Reports, 'trialBalance' | 'balanceSheet'> {
  return {
    trialBalance: async value =>
      await fromLedger(
        context,
        { schema: TRIAL, value: { ...value, kind: 'trial_balance' } },
        { period: untilAsOf, compute: trialBalance },
      ),
    balanceSheet: async value =>
      await fromLedger(
        context,
        { schema: SHEET, value: { ...value, kind: 'balance_sheet' } },
        { period: untilAsOf, compute: balanceSheet },
      ),
  };
}

/** The reports of what moved in a period. */
function periodReports(
  context: Context,
): Pick<Reports, 'profitAndLoss' | 'generalLedger'> {
  return {
    profitAndLoss: async value =>
      await fromLedger(
        context,
        { schema: PL, value: { ...value, kind: 'profit_and_loss' } },
        { period: inPeriod, compute: profitAndLoss },
      ),
    generalLedger: async value =>
      await fromLedger(
        context,
        { schema: GL, value: { ...value, kind: 'general_ledger' } },
        { period: untilTo, compute: generalLedger },
      ),
  };
}

/** The reports of one company, computed from the records of its connection. */
export function createReports(
  sources: ReportSources,
  settings: ReportSettings,
): Reports {
  const context = { sources, settings };
  const { capabilities } = settings;
  return {
    ...dayReports(context),
    ...periodReports(context),
    agedReceivables: async value =>
      await aged(
        context,
        permit(
          RECEIVABLES,
          { ...value, kind: 'aged_receivables' },
          capabilities,
        ),
        sources.invoices,
      ),
    agedPayables: async value =>
      await aged(
        context,
        permit(PAYABLES, { ...value, kind: 'aged_payables' }, capabilities),
        sources.bills,
      ),
  };
}
