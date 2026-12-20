import type { z } from 'zod';
import type { Clock } from '../contract/clock';
import type {
  InFiscalYear,
  NativeAging,
  NativeBalances,
  NativeReportKind,
  NativeReportOf,
  NativeRequests,
  ReportRequestOf,
} from '../contract/native-reports';
import type { Account } from '../model/accounts';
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
import { agedFromVendor, agedReport } from '../reports/aging';
import type { AgingSource } from '../reports/aging';
import { balanceSheet, balanceSheetOf } from '../reports/balance-sheet';
import { balancesFrom } from '../reports/balances';
import type { Balances } from '../reports/balances';
import { generalLedger } from '../reports/general-ledger';
import { fiscalYearStart, ledgerOf } from '../reports/ledger';
import type { Ledger } from '../reports/ledger';
import { profitAndLoss, profitAndLossOf } from '../reports/profit-and-loss';
import { trialBalance, trialBalanceOf } from '../reports/trial-balance';
import type { LedgerLines, Records } from './records';
import { validate } from './validate';

// The reports of a connection (architecture.md sections 3.4 and 6). A report that the adapter
// reads from its vendor is laid out from what the vendor gives. Every other report is computed
// on the accrual basis from the records of the connection.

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

/**
 * Reads a report from the vendor. It gives `undefined`, and sends nothing, when the adapter that
 * serves the company has no handler for the report.
 */
export type NativeReader = {
  readonly [K in NativeReportKind]: (
    request: NativeRequests[K],
  ) => Promise<Result<NativeReportOf<K> | undefined>>;
};

/** The records a report is computed from, and the reports the vendor computes. */
export interface ReportSources {
  readonly native: NativeReader;
  readonly company: () => Promise<Result<CompanyInfo>>;
  readonly accounts: Pick<Records<'account'>, 'all'>;
  readonly contacts: Pick<Records<'contact'>, 'all'>;
  readonly invoices: Pick<Records<'invoice'>, 'all'>;
  readonly creditNotes: Pick<Records<'credit_note'>, 'all'>;
  readonly payments: Pick<Records<'payment'>, 'all'>;
  readonly bills: Pick<Records<'bill'>, 'all'>;
  readonly vendorCredits: Pick<Records<'vendor_credit'>, 'all'>;
  readonly billPayments: Pick<Records<'bill_payment'>, 'all'>;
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

/** The request, checked, when the connection lists the report and its basis. */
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
  return listed.includes(basis) ? checked : err(createError('unsupported'));
}

interface Chart {
  readonly company: CompanyInfo;
  readonly accounts: readonly Account[];
}

/** The company and its whole chart of accounts, archived accounts too. */
async function readChart(sources: ReportSources): Promise<Result<Chart>> {
  const company = await sources.company();
  if (!company.ok) {
    return company;
  }
  const accounts = await collect(
    sources.accounts.all({ includeArchived: true }),
  );
  return accounts.ok
    ? ok({ company: company.value, accounts: accounts.value })
    : accounts;
}

/** The chart and its lines from `from` to `to`, grouped by account. */
async function readLedger(
  sources: ReportSources,
  chart: Chart,
  { from, to }: { readonly from: LocalDate; readonly to: LocalDate },
): Promise<Result<Ledger>> {
  const lines = await collect(sources.ledgerLines.all({ from, to }));
  return lines.ok ? ledgerOf({ ...chart, lines: lines.value }) : lines;
}

/** Lays out what the vendor gave, when each balance is for an account of the chart. */
function fromNative<T, N extends NativeBalances, R>(
  chart: Chart,
  given: { readonly native: N; readonly request: T },
  layout: (balances: Balances, native: N, request: T) => R,
): Result<R> {
  const balances = balancesFrom({ ...chart, ...given.native });
  return balances.ok
    ? ok(layout(balances.value, given.native, given.request))
    : balances;
}

type NativePlan<T, R, N> = Plan<T, R> & {
  readonly read: (request: T, chart: Chart) => Promise<Result<N | undefined>>;
  readonly layout: (balances: Balances, native: N, request: T) => R;
};

/**
 * Reads the report from the vendor when the adapter can, and computes it from the ledger when
 * the basis is the one core computes.
 */
async function served<
  T extends { readonly basis: ReportBasis },
  R,
  N extends NativeBalances,
>(
  sources: ReportSources,
  request: T,
  plan: NativePlan<T, R, N>,
): Promise<Result<R>> {
  const chart = await readChart(sources);
  if (!chart.ok) {
    return chart;
  }
  const native = await plan.read(request, chart.value);
  if (!native.ok) {
    return native;
  }
  if (native.value !== undefined) {
    const given = { native: native.value, request };
    return fromNative(chart.value, given, plan.layout);
  }
  return request.basis === COMPUTED
    ? await computed(sources, { chart: chart.value, request }, plan)
    : err(createError('unsupported'));
}

/** Checks the request, then reads or computes the report. */
async function statement<
  T extends { readonly kind: ReportKind; readonly basis: ReportBasis },
  I,
  R,
  N extends NativeBalances,
>(
  { sources, settings }: Context,
  asked: { readonly schema: z.ZodType<T, I>; readonly value: I },
  plan: NativePlan<T, R, N>,
): Promise<Result<R>> {
  const request = permit(asked.schema, asked.value, settings.capabilities);
  return request.ok ? await served(sources, request.value, plan) : request;
}

/** How a report is computed from the ledger. */
interface Plan<T, R> {
  readonly period: (request: T) => {
    readonly from: LocalDate;
    readonly to: LocalDate;
  };
  readonly compute: (ledger: Ledger, request: T) => R;
}

/** Reads the ledger the request needs, and computes the report from it. */
async function computed<T, R>(
  sources: ReportSources,
  { chart, request }: { readonly chart: Chart; readonly request: T },
  plan: Plan<T, R>,
): Promise<Result<R>> {
  const ledger = await readLedger(sources, chart, plan.period(request));
  return ledger.ok ? ok(plan.compute(ledger.value, request)) : ledger;
}

/** Checks the request, reads the ledger it needs, and computes the report from it. */
async function fromLedger<
  T extends { readonly kind: ReportKind; readonly basis?: ReportBasis },
  I,
  R,
>(
  context: Context,
  asked: { readonly schema: z.ZodType<T, I>; readonly value: I },
  plan: Plan<T, R>,
): Promise<Result<R>> {
  const request = permit(
    asked.schema,
    asked.value,
    context.settings.capabilities,
  );
  if (!request.ok) {
    return request;
  }
  const chart = await readChart(context.sources);
  return chart.ok
    ? await computed(
        context.sources,
        { chart: chart.value, request: request.value },
        plan,
      )
    : chart;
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

interface AgedRequest {
  readonly kind: AgedReport['kind'];
  readonly asOf: LocalDate;
}

type AgedKind = AgedReport['kind'];

/** Every item of one list. */
interface Listed<T> {
  readonly all: () => AsyncGenerator<Result<T>, void, undefined>;
}

type OpenItems = Pick<AgingSource, 'documents' | 'credits' | 'payments'>;

/** The lists that core ages: what is owed, what is credited, and what is paid. */
interface OpenLists {
  readonly documents: Documents;
  readonly credits: Listed<OpenItems['credits'][number]>;
  readonly payments: Listed<OpenItems['payments'][number]>;
}

/** Where an aged report comes from: the vendor, or else the open lists. */
interface AgingSources<K extends AgedKind> extends OpenLists {
  readonly native: (
    request: ReportRequestOf<K>,
  ) => Promise<Result<NativeAging | undefined>>;
}

/** Every item of the open lists, or the first failure. */
async function openOf(lists: OpenLists): Promise<Result<OpenItems>> {
  const documents = await collect(lists.documents.all());
  if (!documents.ok) {
    return documents;
  }
  const credits = await collect(lists.credits.all());
  if (!credits.ok) {
    return credits;
  }
  const payments = await collect(lists.payments.all());
  return payments.ok
    ? ok({
        documents: documents.value,
        credits: credits.value,
        payments: payments.value,
      })
    : payments;
}

/** Ages what is open as of today. */
async function computedAging(
  context: Context,
  request: AgedRequest,
  lists: OpenLists,
): Promise<Result<AgedReport>> {
  const company = await companyToday(context, request.asOf);
  if (!company.ok) {
    return company;
  }
  const found = await openOf(lists);
  if (!found.ok) {
    return found;
  }
  const names = await namesOf(context.sources);
  return names.ok
    ? agedReport({
        ...request,
        ...found.value,
        currency: company.value.homeCurrency,
        names: names.value,
      })
    : names;
}

/** Lays out the aging the vendor made, for any day. */
async function vendorAging(
  { sources }: Context,
  request: AgedRequest,
  given: NativeAging,
): Promise<Result<AgedReport>> {
  const company = await sources.company();
  if (!company.ok) {
    return company;
  }
  const names = await namesOf(sources);
  return names.ok
    ? agedFromVendor({
        ...request,
        currency: company.value.homeCurrency,
        contacts: given.contacts,
        names: names.value,
      })
    : names;
}

/** The aging the vendor makes, or else the aging core computes. */
async function aged<K extends AgedKind>(
  context: Context,
  request: Result<ReportRequestOf<K>>,
  from: AgingSources<K>,
): Promise<Result<AgedReport>> {
  if (!request.ok) {
    return request;
  }
  const given = await from.native(request.value);
  if (!given.ok) {
    return given;
  }
  return given.value === undefined
    ? await computedAging(context, request.value, from)
    : await vendorAging(context, request.value, given.value);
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

const layoutTrial = (
  balances: Balances,
  _native: NativeBalances,
  request: ReportRequestOf<'trial_balance'>,
): TrialBalance => trialBalanceOf(balances, request);

const layoutPeriod = (
  balances: Balances,
  _native: NativeBalances,
  request: ReportRequestOf<'profit_and_loss'>,
): ProfitAndLoss => profitAndLossOf(balances, request);

const layoutSheet = (
  balances: Balances,
  sheet: NativeReportOf<'balance_sheet'>,
  request: ReportRequestOf<'balance_sheet'>,
): BalanceSheet => balanceSheetOf({ ...sheet, balances }, request);

/** What a handler of the reports of one day is asked: the request and the start of its fiscal year. */
const onDay = <R extends { readonly asOf: LocalDate }>(
  request: R,
  { fiscalYearStartMonth, fiscalYearStartDay }: CompanyInfo,
): R & InFiscalYear => ({
  ...request,
  fiscalYearStart: fiscalYearStart(
    request.asOf,
    fiscalYearStartMonth,
    fiscalYearStartDay,
  ),
});

/** The trial balance, read from the vendor when it can, computed otherwise. */
const trialReport =
  (context: Context): Reports['trialBalance'] =>
  async value =>
    await statement(
      context,
      { schema: TRIAL, value: { ...value, kind: 'trial_balance' } },
      {
        period: untilAsOf,
        compute: trialBalance,
        read: async (request, { company }) =>
          await context.sources.native.trial_balance(onDay(request, company)),
        layout: layoutTrial,
      },
    );

/** The balance sheet, read from the vendor when it can, computed otherwise. */
const sheetReport =
  (context: Context): Reports['balanceSheet'] =>
  async value =>
    await statement(
      context,
      { schema: SHEET, value: { ...value, kind: 'balance_sheet' } },
      {
        period: untilAsOf,
        compute: balanceSheet,
        read: async (request, { company }) =>
          await context.sources.native.balance_sheet(onDay(request, company)),
        layout: layoutSheet,
      },
    );

/** The reports of the balances on one day. */
const dayReports = (
  context: Context,
): Pick<Reports, 'trialBalance' | 'balanceSheet'> => ({
  trialBalance: trialReport(context),
  balanceSheet: sheetReport(context),
});

/** The reports of what moved in a period. */
function periodReports(
  context: Context,
): Pick<Reports, 'profitAndLoss' | 'generalLedger'> {
  const { native } = context.sources;
  return {
    profitAndLoss: async value =>
      await statement(
        context,
        { schema: PL, value: { ...value, kind: 'profit_and_loss' } },
        {
          period: inPeriod,
          compute: profitAndLoss,
          read: async request => await native.profit_and_loss(request),
          layout: layoutPeriod,
        },
      ),
    generalLedger: async value =>
      await fromLedger(
        context,
        { schema: GL, value: { ...value, kind: 'general_ledger' } },
        { period: untilTo, compute: generalLedger },
      ),
  };
}

/** What customers owe and what they have in credit. */
const receivable = (sources: ReportSources): OpenLists => ({
  documents: sources.invoices,
  credits: sources.creditNotes,
  payments: sources.payments,
});

/** What the company owes vendors and what it has in credit with them. */
const payable = (sources: ReportSources): OpenLists => ({
  documents: sources.bills,
  credits: sources.vendorCredits,
  payments: sources.billPayments,
});

/** The two aged reports: from the vendor when it ages, else from what is open. */
function agedReports(
  context: Context,
): Pick<Reports, 'agedReceivables' | 'agedPayables'> {
  const { sources, settings } = context;
  const { capabilities } = settings;
  return {
    agedReceivables: async value =>
      await aged(
        context,
        permit(
          RECEIVABLES,
          { ...value, kind: 'aged_receivables' },
          capabilities,
        ),
        { native: sources.native.aged_receivables, ...receivable(sources) },
      ),
    agedPayables: async value =>
      await aged(
        context,
        permit(PAYABLES, { ...value, kind: 'aged_payables' }, capabilities),
        { native: sources.native.aged_payables, ...payable(sources) },
      ),
  };
}

/** The reports of one company, computed from the records of its connection. */
export function createReports(
  sources: ReportSources,
  settings: ReportSettings,
): Reports {
  const context = { sources, settings };
  return {
    ...dayReports(context),
    ...periodReports(context),
    ...agedReports(context),
  };
}
