import { createHash, randomUUID } from 'node:crypto';
import {
  requireBranchPermission,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { countExport, csvCell } from '../csv.mts';
import { problem, sendJson, UUID } from '../http.mts';
import {
  businessDateIsoOf,
  entriesOf,
  GREENFIELD_FUNCTIONAL_CURRENCY,
  isoOfWire,
  wireOfIso,
} from '../ledger.mts';
import { openLedgerCursor, sealLedgerCursor } from '../report-cursor.mts';
import type { LedgerCursorScope } from '../report-cursor.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type {
  FakeFiscalPeriod,
  FakeGlAccount,
  FakeJournalEntry,
  FakeJournalLine,
  FakeReportingLine,
  RunState,
} from '../state.mts';
import { fiscalPeriodCovering } from './fiscal-calendar.mts';
import { chartOf, unclassifiedSchemes } from './gl-accounts.mts';
import { supportedLanguages } from './regulatory-profile.mts';
import { ensureManualJournalsSeeded } from './manual-journals.mts';

/**
 * Financial reports (`ReportController`, `AccountBalanceController`, contract F). Every figure is derived
 * from the run's posted lines (`entriesOf`, ledger.mts) and the run's chart (`chartOf`), so a reversal or
 * an approval made in a run changes every report (R19). Nothing is seeded for reports.
 *
 * The reads carry no route gate: `accounting_report.view` is checked by the service. Without `branch_id`
 * it is held tenant-wide; with it, at that branch, before the branch is looked up (a scoped reader gets
 * one `403 forbidden` for an unknown and a foreign branch alike). Then the scope (a fiscal period xor a
 * window), the branch's organisation, and the report's own lookups, in the order of plan Assumption 3.
 *
 * Amounts (plan Assumption 5 and 8): a figure is `0` when nothing contributed to it, and otherwise the
 * exact sum of the stored values at scale 6 (`1000.000000`). Each line's branch is its entry's branch
 * (`branchId`, `null` for a branchless entry); its id is `ledgerLineId`. A line's own-currency figure is
 * its `amount` on an account not held in the functional currency, and its functional amount otherwise.
 *
 * The ledger page reads `size + 1` movements by `(posting date, line id)` ascending after the cursor's
 * position and seals the next position into a cursor (report-cursor.mts). The cursor's snapshot is the
 * run's entry count at the read: an entry added since then whose line sits inside the window at or
 * before the cursor makes the cursor stale (`422 accounting.report_cursor_stale`, R19).
 *
 * Not modelled (the fake's limits): the `accounting-report` rate limit,
 * `accounting.trial_balance_unbalanced`, `accounting.balance_sheet_unbalanced` and the two `_unreconciled`
 * codes (the fake ledger always balances), a tenant without a pack, an equity account on a cash line, and the 4096-character cap's growth with write concurrency.
 */

const EXPORT_CODE = 'accounting_report.export';
/** The CSV's columns, in the platform's order. */
const EXPORT_COLUMNS = [
  'account_id',
  'account_code',
  'account_name',
  'account_class',
  'opening_signed',
  'debit_movement',
  'credit_movement',
  'closing_signed',
  'closing_debit',
  'closing_credit',
  'account_currency_code',
  'account_currency_opening_signed',
  'account_currency_debit_movement',
  'account_currency_credit_movement',
  'account_currency_closing_signed',
] as const;
/** The text columns, which carry the spreadsheet formula guard; amounts don't. */
const TEXT_COLUMNS: ReadonlySet<string> = new Set(['account_code', 'account_name']);

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;
const MAX_WINDOW_DAYS = 366;
const ZERO = '0';
const ZERO_UNITS = BigInt(0);
const TEN6 = BigInt(1000000);

// --- Problems ---------------------------------------------------------------------------------

const invalidParameter = (detail: string) => problem(400, 'invalid_parameter', detail);
const missingParameter = (name: string) =>
  problem(400, 'missing_parameter', `The ${name} parameter is required.`);
const scopeInvalid = () =>
  problem(
    422,
    'accounting.report_scope_invalid',
    'Give either a fiscal period or both a from and a to date.',
  );
const rangeInvalid = () =>
  problem(422, 'accounting.report_range_invalid', 'The end date is before the start date.');
const rangeTooWide = () =>
  problem(422, 'accounting.report_range_too_wide', 'The range is more than 366 days.');
const branchNotInOrganisation = () =>
  problem(422, 'accounting.branch_not_in_organisation', 'The branch is not in this organisation.');
const periodNotFound = () =>
  problem(404, 'accounting.fiscal_period_not_found', 'The fiscal period was not found.');
const accountNotFound = () =>
  problem(404, 'accounting.gl_account_not_found', 'The GL account was not found.');
const pageSizeInvalid = () =>
  problem(422, 'accounting.report_page_size_invalid', 'The page size must be between 1 and 100.');
export const cursorInvalid = () =>
  problem(422, 'accounting.report_cursor_invalid', 'The cursor is not valid for this report.');
export const cursorStale = () =>
  problem(
    422,
    'accounting.report_cursor_stale',
    'The ledger changed since the previous page; restart from the first page.',
  );
const businessDateUnavailable = () =>
  problem(409, 'accounting.business_date_unavailable', 'The business date is not available.');

// --- Access and parameters --------------------------------------------------------------------

function reportAccess(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  ensureManualJournalsSeeded(context.state);
  return access;
}

/** `requireReportView`: tenant-wide without a branch; at that branch, asked before any lookup. */
function requireReportView(access: AccessContext, branchId: string | null): void {
  if (branchId === null) {
    requirePermission(access, 'accounting_report.view');
  } else {
    requireBranchPermission(access, 'accounting_report.view', branchId);
  }
}

/** The branch must belong to the organisation (after the view check, which a scoped reader fails first). */
function requireBranchInOrganisation(access: AccessContext, branchId: string | null): void {
  if (branchId === null) return;
  const known = access.state.branches.some(
    (branch) => branch.id === branchId && branch.organisationId === access.organisation.id,
  );
  if (!known) throw branchNotInOrganisation();
}

/** A uuid parameter, lower-cased; absent is null, malformed is `invalid_parameter` (the controller's check). */
function uuidParam(query: URLSearchParams, name: string): string | null {
  const raw = query.get(name);
  if (raw === null) return null;
  if (!UUID.test(raw)) throw invalidParameter(`The ${name} parameter must be a uuid.`);
  return raw.toLowerCase();
}

/** A `dd-MM-yyyy` parameter as ISO; absent is null, anything else `invalid_parameter`. */
function wireDateParam(query: URLSearchParams, name: string): string | null {
  const raw = query.get(name);
  if (raw === null) return null;
  const iso = isoOfWire(raw);
  if (iso === null) throw invalidParameter(`The ${name} parameter must be a date as dd-MM-yyyy.`);
  return iso;
}

/** A required `dd-MM-yyyy` parameter as ISO. */
export function requiredWireDate(query: URLSearchParams, name: string): string {
  if (query.get(name) === null) throw missingParameter(name);
  const iso = wireDateParam(query, name);
  if (iso === null) throw missingParameter(name);
  return iso;
}

/** The account id in the path, lower-cased; a malformed id is `invalid_parameter`. */
function accountIdParam(context: RouteContext): string {
  const id = context.params.account_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('The account id is not valid.');
  return id.toLowerCase();
}

function findAccount(state: RunState, accountId: string): FakeGlAccount {
  const account = chartOf(state).find((candidate) => candidate.id === accountId);
  if (account === undefined) throw accountNotFound();
  return account;
}

// --- Window -----------------------------------------------------------------------------------

/** The run's fiscal periods. Any calendar lookup seeds the run's calendar (fiscal-calendar.mts). */
function periodsOf(state: RunState): FakeFiscalPeriod[] {
  fiscalPeriodCovering(state, '0001-01-01');
  return state.fiscalPeriods ?? [];
}

/** `ReportWindowPolicy`: the window ends on or after it starts, and covers at most 366 days inclusive. */
export function checkWindow(from: string, to: string): void {
  if (to < from) throw rangeInvalid();
  const days =
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
  if (days > MAX_WINDOW_DAYS) throw rangeTooWide();
}

interface Span {
  /** ISO. */
  from: string;
  to: string;
  periodId: string | null;
}

/** A boolean query parameter, false when absent. */
function booleanParam(query: URLSearchParams, key: string): boolean {
  const value = query.get(key);
  if (value === null || value === 'false') return false;
  if (value === 'true') return true;
  throw problem(400, 'invalid_parameter', `The ${key} is not valid.`);
}

/** The scope of a trial balance, roll-up or income statement: a fiscal period xor a window. */
function spanOf(
  state: RunState,
  scope: { periodId: string | null; from: string | null; to: string | null },
): Span {
  if (scope.periodId !== null) {
    if (scope.from !== null || scope.to !== null) throw scopeInvalid();
    const period = periodsOf(state).find((candidate) => candidate.id === scope.periodId);
    if (period === undefined) throw periodNotFound();
    checkWindow(period.startDate, period.endDate);
    return { from: period.startDate, to: period.endDate, periodId: period.id };
  }
  if (scope.from === null || scope.to === null) throw scopeInvalid();
  checkWindow(scope.from, scope.to);
  return { from: scope.from, to: scope.to, periodId: null };
}

// --- Amounts ----------------------------------------------------------------------------------

/** A stored decimal (optionally negative) as units of 10^-6. */
function unitsOf(text: string): bigint {
  const negative = text.startsWith('-');
  const digits = negative ? text.slice(1) : text;
  const [whole = '0', fraction = ''] = digits.split('.');
  const units = BigInt(`${whole}${fraction.padEnd(6, '0')}`);
  return negative ? -units : units;
}

/** Units of 10^-6 as the wire's scale-6 decimal string. */
function wireUnits(units: bigint): string {
  const negative = units < ZERO_UNITS;
  const magnitude = negative ? -units : units;
  const whole = magnitude / TEN6;
  const fraction = String(magnitude % TEN6).padStart(6, '0');
  return `${negative ? '-' : ''}${String(whole)}.${fraction}`;
}

/** A figure over `count` contributing rows: `0` when none contributed, else the scale-6 sum. */
const figure = (count: number, units: bigint): string => (count === 0 ? ZERO : wireUnits(units));

/** The sign a side carries: debit positive, credit negative. */
const signedOf = (magnitude: bigint, side: string): bigint =>
  side === 'DEBIT' ? magnitude : -magnitude;

/** The statement's presented amount: assets and expenses keep the sign, the rest are negated. */
const presentedOf = (accountClass: string, signedUnits: bigint): bigint =>
  accountClass === 'ASSET' || accountClass === 'EXPENSE' ? signedUnits : -signedUnits;

// --- Posting rows -----------------------------------------------------------------------------

/** A line's id: deterministic, from the entry id and the line's 1-based number (R19). */
export function ledgerLineId(entryId: string, lineNumber: number): string {
  const hex = createHash('sha256')
    .update(`${entryId}#${String(lineNumber)}`)
    .digest('hex')
    .slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** One posted line, flattened: its account, date, branch and both currencies' magnitudes. */
interface PostingRow {
  accountId: string;
  postingDate: string;
  branchId: string | null;
  lineId: string;
  entryIndex: number;
  entry: FakeJournalEntry;
  line: FakeJournalLine;
  side: string;
  /** Magnitudes, units of 10^-6: the functional amount, and the amount in the account's currency. */
  functional: bigint;
  own: bigint;
}

function rowsOf(state: RunState): PostingRow[] {
  const accounts = new Map(chartOf(state).map((account) => [account.id, account]));
  const rows: PostingRow[] = [];
  entriesOf(state).forEach((entry, entryIndex) => {
    entry.lines.forEach((line, index) => {
      const account = accounts.get(line.accountId);
      if (account === undefined) {
        throw new Error(`a posted line names no chart account (${line.accountId})`);
      }
      const ownText =
        account.currencyCode === GREENFIELD_FUNCTIONAL_CURRENCY
          ? line.functionalAmount
          : line.amount;
      rows.push({
        accountId: line.accountId,
        postingDate: entry.postingDate,
        branchId: entry.branchId,
        lineId: ledgerLineId(entry.id, index + 1),
        entryIndex,
        entry,
        line,
        side: line.side,
        functional: unitsOf(line.functionalAmount),
        own: unitsOf(ownText),
      });
    });
  });
  return rows;
}

const onBranch =
  (branchId: string | null) =>
  (row: PostingRow): boolean =>
    branchId === null || row.branchId === branchId;

const inRange = (date: string, from: string, to: string): boolean => from <= date && date <= to;

const signedFunctional = (row: PostingRow): bigint => signedOf(row.functional, row.side);
const signedOwn = (row: PostingRow): bigint => signedOf(row.own, row.side);

function sumOf(rows: readonly PostingRow[], pick: (row: PostingRow) => bigint): bigint {
  return rows.reduce((total, row) => total + pick(row), ZERO_UNITS);
}

interface Net {
  count: number;
  signed: bigint;
  ownSigned: bigint;
}

function netOf(rows: readonly PostingRow[]): Net {
  return {
    count: rows.length,
    signed: sumOf(rows, signedFunctional),
    ownSigned: sumOf(rows, signedOwn),
  };
}

const byCode = (a: FakeGlAccount, b: FakeGlAccount): number =>
  a.code < b.code ? -1 : a.code > b.code ? 1 : 0;

/** Each account's depth in the chart, a root being 1. */
function depthFunction(chart: readonly FakeGlAccount[]): (account: FakeGlAccount) => number {
  const byId = new Map(chart.map((account) => [account.id, account]));
  const depths = new Map<string, number>();
  const depthOf = (account: FakeGlAccount): number => {
    const known = depths.get(account.id);
    if (known !== undefined) return known;
    const parent = account.parentAccountId === null ? undefined : byId.get(account.parentAccountId);
    const depth = parent === undefined ? 1 : depthOf(parent) + 1;
    depths.set(account.id, depth);
    return depth;
  };
  return depthOf;
}

/** The ids of `rootId` and every account beneath it. */
function subtreeOf(chart: readonly FakeGlAccount[], rootId: string): Set<string> {
  const children = new Map<string, string[]>();
  for (const account of chart) {
    if (account.parentAccountId !== null) {
      children.set(account.parentAccountId, [
        ...(children.get(account.parentAccountId) ?? []),
        account.id,
      ]);
    }
  }
  const ids = new Set<string>();
  const pending = [rootId];
  for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
    if (ids.has(id)) continue;
    ids.add(id);
    pending.push(...(children.get(id) ?? []));
  }
  return ids;
}

// --- Trial balance ----------------------------------------------------------------------------

/** A trial balance line and its closing figure (functional, units), for the totals. */
interface TrialLine {
  wire: Record<string, string>;
  closing: bigint;
}

/**
 * `excludeClosing` leaves out the `CLOSING` journals dated inside the window; an earlier year's stay in
 * the openings.
 */
function trialBalanceLines(
  state: RunState,
  branchId: string | null,
  span: Span,
  excludeClosing: boolean,
): TrialLine[] {
  const rows = rowsOf(state).filter(onBranch(branchId));
  return [...chartOf(state)].sort(byCode).flatMap((account): TrialLine[] => {
    const mine = rows.filter((row) => row.accountId === account.id);
    const opening = mine.filter((row) => row.postingDate < span.from);
    const moved = mine.filter(
      (row) =>
        inRange(row.postingDate, span.from, span.to) &&
        !(excludeClosing && row.entry.entryType === 'CLOSING'),
    );
    const openingNet = netOf(opening);
    const closing = openingNet.signed + sumOf(moved, signedFunctional);
    const ownClosing = openingNet.ownSigned + sumOf(moved, signedOwn);
    const active =
      openingNet.signed !== ZERO_UNITS ||
      openingNet.ownSigned !== ZERO_UNITS ||
      moved.length > 0 ||
      closing !== ZERO_UNITS ||
      ownClosing !== ZERO_UNITS;
    if (!active) return [];

    const debits = moved.filter((row) => row.side === 'DEBIT');
    const credits = moved.filter((row) => row.side !== 'DEBIT');
    const closingCount = opening.length + moved.length;
    return [
      {
        closing,
        wire: {
          account_id: account.id,
          account_code: account.code,
          account_name: account.name,
          account_class: account.accountClass,
          opening_signed: figure(opening.length, openingNet.signed),
          debit_movement: figure(
            debits.length,
            sumOf(debits, (row) => row.functional),
          ),
          credit_movement: figure(
            credits.length,
            sumOf(credits, (row) => row.functional),
          ),
          closing_signed: figure(closingCount, closing),
          closing_debit: closing > ZERO_UNITS ? wireUnits(closing) : ZERO,
          closing_credit: closing < ZERO_UNITS ? wireUnits(-closing) : ZERO,
          account_currency_code: account.currencyCode,
          account_currency_opening_signed: figure(opening.length, openingNet.ownSigned),
          account_currency_debit_movement: figure(
            debits.length,
            sumOf(debits, (row) => row.own),
          ),
          account_currency_credit_movement: figure(
            credits.length,
            sumOf(credits, (row) => row.own),
          ),
          account_currency_closing_signed: figure(closingCount, ownClosing),
        },
      },
    ];
  });
}

// --- Statements -------------------------------------------------------------------------------

/** A statement line: its wire shape, and the presented amount (units) for the section total. */
interface StatementLine {
  wire: Record<string, unknown>;
  amount: bigint;
}

/** The statement's lines of one account class over the rows: POSTABLE accounts with a figure only. */
function statementLinesOf(
  chart: readonly FakeGlAccount[],
  rows: readonly PostingRow[],
  accountClass: string,
  depthOf: (account: FakeGlAccount) => number,
): StatementLine[] {
  return [...chart]
    .filter((account) => account.usage === 'POSTABLE' && account.accountClass === accountClass)
    .sort(byCode)
    .flatMap((account): StatementLine[] => {
      const net = netOf(rows.filter((row) => row.accountId === account.id));
      if (net.signed === ZERO_UNITS && net.ownSigned === ZERO_UNITS) return [];
      const amount = presentedOf(accountClass, net.signed);
      const ownAmount = presentedOf(accountClass, net.ownSigned);
      return [
        {
          amount,
          wire: {
            account_id: account.id,
            account_code: account.code,
            account_name: account.name,
            account_class: account.accountClass,
            parent_account_id: account.parentAccountId,
            depth: depthOf(account),
            signed_amount: wireUnits(net.signed),
            amount: wireUnits(amount),
            account_currency_code: account.currencyCode,
            account_currency_signed_amount: wireUnits(net.ownSigned),
            account_currency_amount: wireUnits(ownAmount),
          },
        },
      ];
    });
}

function sectionTotal(lines: readonly StatementLine[]): string {
  return figure(
    lines.length,
    lines.reduce((total, line) => total + line.amount, ZERO_UNITS),
  );
}

/** `ComparativeDates.priorYear`: a year earlier; a month's last day stays its last day. ISO. */
function priorYear(date: string): string {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const lastDay = (inYear: number) => new Date(Date.UTC(inYear, month, 0)).getUTCDate();
  const priorDay = day === lastDay(year) ? lastDay(year - 1) : Math.min(day, lastDay(year - 1));
  return `${String(year - 1).padStart(4, '0')}-${date.slice(5, 7)}-${String(priorDay).padStart(2, '0')}`;
}

function shiftDay(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

/** `BooksOpening`: when the books opened, and the first day of a window they cover. ISO in, wire out. */
function booksOpening(state: RunState) {
  const openedOn = (state.openingBatches ?? []).find(
    ({ status }) => status === 'POSTED',
  )?.openingDate;
  return {
    openedOn: openedOn === undefined ? null : wireOfIso(openedOn),
    coversFrom: (window: Pick<Span, 'from' | 'to'>) => {
      const firstDay =
        openedOn !== undefined && shiftDay(openedOn, 1) > window.from
          ? shiftDay(openedOn, 1)
          : window.from;
      return firstDay <= window.to ? wireOfIso(firstDay) : null;
    },
  };
}

/** `ComparativeDates.window`: it starts the day after the prior date of the window's eve. */
function comparativeSpan(span: Span): Span {
  return {
    from: shiftDay(priorYear(shiftDay(span.from, -1)), 1),
    to: priorYear(span.to),
    periodId: null,
  };
}

/** One window's figures of the income statement: its own, or those a year earlier. */
function incomeStatementFigures(state: RunState, branchId: string | null, span: Span) {
  const chart = chartOf(state);
  const depthOf = depthFunction(chart);
  const rows = rowsOf(state)
    .filter(onBranch(branchId))
    .filter((row) => inRange(row.postingDate, span.from, span.to))
    // The statement always leaves the year-end closing journals out.
    .filter((row) => row.entry.entryType !== 'CLOSING');
  const income = statementLinesOf(chart, rows, 'INCOME', depthOf);
  const expenses = statementLinesOf(chart, rows, 'EXPENSE', depthOf);
  const incomeTotal = income.reduce((total, line) => total + line.amount, ZERO_UNITS);
  const expenseTotal = expenses.reduce((total, line) => total + line.amount, ZERO_UNITS);
  return {
    fiscal_period_id: span.periodId,
    from_date: wireOfIso(span.from),
    to_date: wireOfIso(span.to),
    covers_from: booksOpening(state).coversFrom(span),
    income: {
      section: 'INCOME',
      lines: income.map((line) => line.wire),
      total: sectionTotal(income),
    },
    expenses: {
      section: 'EXPENSES',
      lines: expenses.map((line) => line.wire),
      total: sectionTotal(expenses),
    },
    net_income: figure(income.length + expenses.length, incomeTotal - expenseTotal),
  };
}

/** One date's figures of the balance sheet: its own, or those a year earlier. */
function balanceSheetFigures(state: RunState, branchId: string | null, asOf: string) {
  const chart = chartOf(state);
  const depthOf = depthFunction(chart);
  const rows = rowsOf(state)
    .filter(onBranch(branchId))
    .filter((row) => row.postingDate <= asOf);
  const assets = statementLinesOf(chart, rows, 'ASSET', depthOf);
  const liabilities = statementLinesOf(chart, rows, 'LIABILITY', depthOf);
  const equity = statementLinesOf(chart, rows, 'EQUITY', depthOf);
  // Current earnings: income less expenses not yet closed (a year-end close clears them).
  const earningIds = new Set(
    chart
      .filter(
        (account) =>
          account.usage === 'POSTABLE' &&
          (account.accountClass === 'INCOME' || account.accountClass === 'EXPENSE'),
      )
      .map((account) => account.id),
  );
  const earningRows = rows.filter((row) => earningIds.has(row.accountId));
  const currentEarnings = -sumOf(earningRows, signedFunctional);
  const assetTotal = assets.reduce((total, line) => total + line.amount, ZERO_UNITS);
  const liabilityAndEquity = [...liabilities, ...equity].reduce(
    (total, line) => total + line.amount,
    currentEarnings,
  );
  return {
    as_of_date: wireOfIso(asOf),
    assets: {
      section: 'ASSETS',
      lines: assets.map((line) => line.wire),
      total: sectionTotal(assets),
    },
    liabilities: {
      section: 'LIABILITIES',
      lines: liabilities.map((line) => line.wire),
      total: sectionTotal(liabilities),
    },
    equity: {
      section: 'EQUITY',
      lines: equity.map((line) => line.wire),
      total: sectionTotal(equity),
    },
    current_earnings: figure(earningRows.length, currentEarnings),
    total_assets: figure(assets.length, assetTotal),
    total_liabilities_and_equity: figure(
      liabilities.length + equity.length + earningRows.length,
      liabilityAndEquity,
    ),
    balanced: true,
  };
}

// --- Ledger -----------------------------------------------------------------------------------

/** A place in the ledger's order: a posting date, then a line id. */
interface Position {
  postingDate: string;
  lineId: string;
}

/** The ledger's order: posting date, then line id. */
const compareRows = (a: Position, b: Position): number => {
  if (a.postingDate !== b.postingDate) return a.postingDate < b.postingDate ? -1 : 1;
  return a.lineId < b.lineId ? -1 : a.lineId > b.lineId ? 1 : 0;
};

/** The page size: default 25; anything outside 1 to 100 is `422 accounting.report_page_size_invalid`. */
export function pageSizeOf(raw: string | null): number {
  if (raw === null) return DEFAULT_PAGE_SIZE;
  const size = Number(raw);
  if (!Number.isInteger(size) || size < 1 || size > MAX_PAGE_SIZE) throw pageSizeInvalid();
  return size;
}

// --- Routes -----------------------------------------------------------------------------------

// --- Statements read through the pack's lines --------------------------------------------------

/** `JooqStatementMovementQueries.classOf`: a reversal takes the class of the journal it reverses. */
function movementClassOf(state: RunState, entry: FakeJournalEntry): string | null {
  const original = entriesOf(state).find((other) => other.id === entry.reversesJournalEntryId);
  const type = (original ?? entry).entryType;
  return ['OPENING', 'CLOSING', 'APPROPRIATION', 'REVALUATION'].includes(type) ? type : null;
}

/** The figures of a set of accounts over a window (`WindowLedger`), debit positive. */
function windowLedger(state: RunState, branchId: string | null, span: Span) {
  const rows = rowsOf(state)
    .filter(onBranch(branchId))
    .filter((row) => row.postingDate <= span.to);
  return (accountIds: ReadonlySet<string>) => {
    const mine = rows.filter((row) => accountIds.has(row.accountId));
    const inside = mine.filter((row) => row.postingDate >= span.from);
    const moved = (movementClass: string | null) =>
      sumOf(
        inside.filter((row) => movementClassOf(state, row.entry) === movementClass),
        signedFunctional,
      );
    return {
      before: sumOf(
        mine.filter((row) => row.postingDate < span.from),
        signedFunctional,
      ),
      after: sumOf(mine, signedFunctional),
      opening: moved('OPENING'),
      closing: moved('CLOSING'),
      appropriation: moved('APPROPRIATION'),
      revaluation: moved('REVALUATION'),
      ordinary: moved(null),
    };
  };
}

/** A figure the platform computes from sums: a nil one is `0` whatever contributed. */
const wire = (units: bigint): string => (units === ZERO_UNITS ? ZERO : wireUnits(units));

const accountsWhere = (state: RunState, matches: (account: FakeGlAccount) => boolean) =>
  new Set(
    chartOf(state)
      .filter(matches)
      .map((account) => account.id),
  );
const isProfitAndLoss = (account: FakeGlAccount): boolean =>
  account.accountClass === 'INCOME' || account.accountClass === 'EXPENSE';

type LineAccounts = (line: FakeReportingLine) => ReadonlySet<string>;

function cashFlowFigures(
  state: RunState,
  branchId: string | null,
  span: Span,
  lines: readonly FakeReportingLine[],
  accountsOn: LineAccounts,
  labelOf: (line: FakeReportingLine) => string,
) {
  const ledger = windowLedger(state, branchId, span);
  const earnings = ledger(accountsWhere(state, isProfitAndLoss));
  const cash = ledger(
    new Set(
      lines.filter((line) => line.section === 'CASH').flatMap((line) => [...accountsOn(line)]),
    ),
  );
  const netIncome = -(earnings.after - earnings.before - earnings.closing);
  const openedEarnings = -earnings.opening;
  const netSurplus = netIncome - openedEarnings;
  const section = (name: string, added = ZERO_UNITS) => {
    const amounts = lines
      .filter((line) => line.section === name)
      .map((line) => ({ line, amount: -ledger(accountsOn(line)).ordinary }));
    const total = amounts.reduce((sum, { amount }) => sum + amount, added);
    return {
      total,
      body: {
        lines: amounts.map(({ line, amount }) => ({
          line_code: line.lineCode,
          label: labelOf(line),
          amount: wire(amount),
        })),
        total: wire(total),
      },
    };
  };
  const operating = section('OPERATING', netSurplus + earnings.revaluation);
  const investing = section('INVESTING');
  const financing = section('FINANCING');
  return {
    opening_cash: wire(cash.before + cash.opening),
    net_income: wire(netIncome),
    opened_earnings: wire(openedEarnings),
    net_surplus: wire(netSurplus),
    unrealised_exchange_differences: wire(earnings.revaluation),
    operating: operating.body,
    investing: investing.body,
    financing: financing.body,
    exchange_effect_on_cash: wire(cash.revaluation),
    net_change_in_cash: wire(
      operating.total + investing.total + financing.total + cash.revaluation,
    ),
    closing_cash: wire(cash.after),
  };
}

function equityFigures(
  state: RunState,
  branchId: string | null,
  span: Span,
  lines: readonly FakeReportingLine[],
  accountsOn: LineAccounts,
  labelOf: (line: FakeReportingLine) => string,
) {
  const ledger = windowLedger(state, branchId, span);
  const rowsFor = (accountIds: ReadonlySet<string>, earnings: boolean) => {
    const net = ledger(accountIds);
    const moved = -(net.ordinary + net.revaluation);
    return {
      opening: wire(-(net.before + net.opening)),
      surplus: earnings ? wire(moved) : ZERO,
      year_end_close: wire(-net.closing),
      appropriation: wire(-net.appropriation),
      other_movements: earnings ? ZERO : wire(moved),
      closing: wire(-net.after),
    };
  };
  const columns = [
    ...lines.map((line) => rowsFor(accountsOn(line), false)),
    rowsFor(accountsWhere(state, isProfitAndLoss), true),
  ];
  const total = (key: keyof ReturnType<typeof rowsFor>) =>
    wire(columns.reduce((sum, column) => sum + unitsOf(column[key]), ZERO_UNITS));
  return {
    components: lines.map((line, index) => ({
      line_code: line.lineCode,
      label: labelOf(line),
      rows: columns[index],
    })),
    unclosed_earnings: columns.at(-1),
    total: {
      opening: total('opening'),
      surplus: total('surplus'),
      year_end_close: total('year_end_close'),
      appropriation: total('appropriation'),
      other_movements: total('other_movements'),
      closing: total('closing'),
    },
  };
}

/** `ClassifiedStatementService.statement`: the window, the language, then every account classified. */
function classifiedStatement(
  context: RouteContext,
  scheme: 'CASH_FLOW' | 'EQUITY_COMPONENT',
  figures: typeof cashFlowFigures | typeof equityFigures,
): void {
  const access = reportAccess(context);
  const { query, state } = context;
  const from = wireDateParam(query, 'from');
  const to = wireDateParam(query, 'to');
  const periodId = uuidParam(query, 'fiscal_period_id');
  const branchId = uuidParam(query, 'branch_id');
  const comparative = booleanParam(query, 'comparative');

  requireReportView(access, branchId);
  const span = spanOf(state, { periodId, from, to });
  requireBranchInOrganisation(access, branchId);
  const language = query.get('language_code') ?? 'en';
  if (!supportedLanguages(state).includes(language)) {
    throw problem(
      422,
      'accounting.statement_language_unavailable',
      'The statement is not available in this language.',
    );
  }
  const held = (accountId: string) => state.classification?.held[accountId] ?? [];
  const missing = chartOf(state)
    .filter((account) => account.status === 'ACTIVE' || account.status === 'INACTIVE')
    .filter(
      (account) => unclassifiedSchemes(state, account, held(account.id), [scheme]).length > 0,
    );
  if (missing.length > 0) {
    const codes = missing.map((account) => account.code).sort();
    throw problem(
      422,
      'accounting.statement_accounts_unclassified',
      `These accounts are not classified under ${scheme}: ${codes.slice(0, 50).join(', ')}.`,
    );
  }

  const lines = (state.classification?.lines ?? []).filter(
    (line) => line.scheme === scheme && line.inForce,
  );
  const opening = booksOpening(state);
  const year = (window: Span) => {
    return {
      fiscal_period_id: window.periodId,
      from_date: wireOfIso(window.from),
      to_date: wireOfIso(window.to),
      covers_from: opening.coversFrom(window),
      books_opened_on: opening.openedOn,
      ...figures(
        state,
        branchId,
        window,
        lines,
        (line) => accountsWhere(state, (account) => held(account.id).includes(line.id)),
        // The fake's lines have an English label only; another language is marked with its code.
        (line) => (language === 'en' ? line.label : `${line.label} (${language})`),
      ),
    };
  };
  sendJson(context.res, 200, {
    functional_currency_code: GREENFIELD_FUNCTIONAL_CURRENCY,
    branch_id: branchId,
    pack_version_id: '0c1c0000-0000-4000-8000-000000000001',
    language_code: language,
    ...year(span),
    comparative: comparative ? year(comparativeSpan(span)) : null,
  });
}

export const reportRoutes: readonly Route[] = [
  route('GET', '/api/v1/accounting/reports/trial-balance', (context) => {
    const access = reportAccess(context);
    const { query, state } = context;
    const from = wireDateParam(query, 'from');
    const to = wireDateParam(query, 'to');
    const periodId = uuidParam(query, 'fiscal_period_id');
    const branchId = uuidParam(query, 'branch_id');

    const excludeClosing = booleanParam(query, 'exclude_closing_journals');
    requireReportView(access, branchId);
    const span = spanOf(state, { periodId, from, to });
    requireBranchInOrganisation(access, branchId);

    const lines = trialBalanceLines(state, branchId, span, excludeClosing);
    const debits = lines.filter((line) => line.closing > ZERO_UNITS);
    const credits = lines.filter((line) => line.closing < ZERO_UNITS);
    sendJson(context.res, 200, {
      functional_currency_code: GREENFIELD_FUNCTIONAL_CURRENCY,
      branch_id: branchId,
      fiscal_period_id: span.periodId,
      from_date: wireOfIso(span.from),
      to_date: wireOfIso(span.to),
      lines: lines.map((line) => line.wire),
      total_debit:
        debits.length === 0
          ? ZERO
          : wireUnits(debits.reduce((total, line) => total + line.closing, ZERO_UNITS)),
      total_credit:
        credits.length === 0
          ? ZERO
          : wireUnits(-credits.reduce((total, line) => total + line.closing, ZERO_UNITS)),
      balanced: true,
    });
  }),

  // TrialBalanceExportController: the export code with its view, at the branch or tenant-wide, before any
  // lookup; the file has no totals, window or branch.
  route('GET', '/api/v1/accounting/reports/trial-balance/export', (context) => {
    const access = reportAccess(context);
    const { query, state } = context;
    const from = wireDateParam(query, 'from');
    const to = wireDateParam(query, 'to');
    const periodId = uuidParam(query, 'fiscal_period_id');
    const branchId = uuidParam(query, 'branch_id');
    const excludeClosing = booleanParam(query, 'exclude_closing_journals');

    if (branchId === null) requirePermission(access, EXPORT_CODE);
    else requireBranchPermission(access, EXPORT_CODE, branchId);
    const span = spanOf(state, { periodId, from, to });
    requireBranchInOrganisation(access, branchId);
    const lines = trialBalanceLines(state, branchId, span, excludeClosing);
    if (lines.length > (state.reportExportCap ?? 10_000)) {
      throw problem(
        400,
        'accounting.report_export_too_large',
        'Too many accounts for one export. Name a branch to export fewer.',
      );
    }
    countExport(state);
    const rows = lines.map(({ wire }) =>
      EXPORT_COLUMNS.map((column) =>
        TEXT_COLUMNS.has(column) ? csvCell(wire[column] ?? null) : wire[column],
      ).join(','),
    );
    context.res.writeHead(200, {
      'Content-Type': 'text/csv;charset=UTF-8',
      'Content-Disposition': `attachment; filename="trial-balance-${wireOfIso(span.from)}-${wireOfIso(span.to)}.csv"`,
      'Cache-Control': 'no-store',
      'X-Request-Id': randomUUID(),
    });
    context.res.end(`${[EXPORT_COLUMNS.join(','), ...rows].join('\r\n')}\r\n`);
  }),

  route('GET', '/api/v1/accounting/reports/account-rollup', (context) => {
    const access = reportAccess(context);
    const { query, state } = context;
    const from = wireDateParam(query, 'from');
    const to = wireDateParam(query, 'to');
    const periodId = uuidParam(query, 'fiscal_period_id');
    const branchId = uuidParam(query, 'branch_id');
    const rootId = uuidParam(query, 'root_account_id');

    requireReportView(access, branchId);
    const span = spanOf(state, { periodId, from, to });
    requireBranchInOrganisation(access, branchId);
    const chart = chartOf(state);
    const root = rootId === null ? undefined : findAccount(state, rootId);

    const depthOf = depthFunction(chart);
    const offset = root === undefined ? 0 : depthOf(root) - 1;
    const beneath = root === undefined ? null : subtreeOf(chart, root.id);
    const rows = rowsOf(state)
      .filter(onBranch(branchId))
      .filter((row) => inRange(row.postingDate, span.from, span.to));

    const items = [...chart]
      .filter((account) => beneath === null || beneath.has(account.id))
      .sort(byCode)
      .map((account) => {
        const own = rows.filter((row) => row.accountId === account.id);
        const subtreeIds = subtreeOf(chart, account.id);
        const subtree = rows.filter((row) => subtreeIds.has(row.accountId));
        return {
          account_id: account.id,
          account_code: account.code,
          account_name: account.name,
          account_class: account.accountClass,
          parent_account_id: account.parentAccountId,
          depth: depthOf(account) - offset,
          own_signed: figure(own.length, sumOf(own, signedFunctional)),
          subtree_signed: figure(subtree.length, sumOf(subtree, signedFunctional)),
        };
      });
    sendJson(context.res, 200, {
      functional_currency_code: GREENFIELD_FUNCTIONAL_CURRENCY,
      branch_id: branchId,
      fiscal_period_id: span.periodId,
      from_date: wireOfIso(span.from),
      to_date: wireOfIso(span.to),
      items,
    });
  }),

  route('GET', '/api/v1/accounting/reports/income-statement', (context) => {
    const access = reportAccess(context);
    const { query, state } = context;
    const from = wireDateParam(query, 'from');
    const to = wireDateParam(query, 'to');
    const periodId = uuidParam(query, 'fiscal_period_id');
    const branchId = uuidParam(query, 'branch_id');
    const comparative = booleanParam(query, 'comparative');

    requireReportView(access, branchId);
    const span = spanOf(state, { periodId, from, to });
    requireBranchInOrganisation(access, branchId);
    sendJson(context.res, 200, {
      functional_currency_code: GREENFIELD_FUNCTIONAL_CURRENCY,
      branch_id: branchId,
      books_opened_on: booksOpening(state).openedOn,
      ...incomeStatementFigures(state, branchId, span),
      comparative: comparative
        ? incomeStatementFigures(state, branchId, comparativeSpan(span))
        : null,
    });
  }),

  route('GET', '/api/v1/accounting/reports/cash-flow-statement', (context) => {
    classifiedStatement(context, 'CASH_FLOW', cashFlowFigures);
  }),

  route('GET', '/api/v1/accounting/reports/changes-in-equity', (context) => {
    classifiedStatement(context, 'EQUITY_COMPONENT', equityFigures);
  }),

  route('GET', '/api/v1/accounting/reports/balance-sheet', (context) => {
    const access = reportAccess(context);
    const { query, state } = context;
    const asOf = requiredWireDate(query, 'as_of');
    const branchId = uuidParam(query, 'branch_id');
    const comparative = booleanParam(query, 'comparative');

    requireReportView(access, branchId);
    requireBranchInOrganisation(access, branchId);
    sendJson(context.res, 200, {
      functional_currency_code: GREENFIELD_FUNCTIONAL_CURRENCY,
      branch_id: branchId,
      books_opened_on: booksOpening(state).openedOn,
      ...balanceSheetFigures(state, branchId, asOf),
      comparative: comparative ? balanceSheetFigures(state, branchId, priorYear(asOf)) : null,
    });
  }),

  route('GET', '/api/v1/accounting/reports/gl-accounts/:account_id/ledger', (context) => {
    const access = reportAccess(context);
    const { query, state } = context;
    const accountId = accountIdParam(context);
    const from = requiredWireDate(query, 'from');
    const to = requiredWireDate(query, 'to');
    const branchId = uuidParam(query, 'branch_id');
    const sizeRaw = query.get('size');
    if (sizeRaw !== null && !/^-?\d+$/.test(sizeRaw)) {
      throw invalidParameter('The size parameter must be a whole number.');
    }
    // An empty cursor is treated as absent (plan Assumption 2).
    const cursorParam = query.get('cursor');
    const cursorRaw = cursorParam === '' ? null : cursorParam;

    requireReportView(access, branchId);
    checkWindow(from, to);
    requireBranchInOrganisation(access, branchId);
    const account = findAccount(state, accountId);
    const size = pageSizeOf(sizeRaw);

    const scope: LedgerCursorScope = {
      organisationId: access.organisation.id,
      actorId: access.claims.userId,
      accountId: account.id,
      branchId,
      from,
      to,
    };
    const rows = rowsOf(state)
      .filter(onBranch(branchId))
      .filter((row) => row.accountId === account.id);
    const recordedNow = entriesOf(state).length;

    let openingSigned: string;
    let openingOwn: string;
    let remaining: PostingRow[];
    let running: bigint;
    let ownRunning: bigint;
    if (cursorRaw === null) {
      const opening = netOf(rows.filter((row) => row.postingDate < from));
      openingSigned = figure(opening.count, opening.signed);
      openingOwn = figure(opening.count, opening.ownSigned);
      running = opening.signed;
      ownRunning = opening.ownSigned;
      remaining = rows.filter((row) => inRange(row.postingDate, from, to)).sort(compareRows);
    } else {
      const sealed = openLedgerCursor(cursorRaw, scope);
      if (sealed === null) throw cursorInvalid();
      const position: Position = { postingDate: sealed.afterDate, lineId: sealed.afterLineId };
      const windowed = rows.filter((row) => inRange(row.postingDate, from, to));
      // A line recorded since the page was read, inside the window, at or before the cursor.
      const stale = windowed.some(
        (row) => row.entryIndex >= sealed.recordedThrough && compareRows(row, position) <= 0,
      );
      if (stale) throw cursorStale();
      openingSigned = sealed.balance;
      openingOwn = sealed.ownBalance;
      running = unitsOf(sealed.balance);
      ownRunning = unitsOf(sealed.ownBalance);
      remaining = windowed.filter((row) => compareRows(row, position) > 0).sort(compareRows);
    }

    const page = remaining.slice(0, size);
    const movements = page.map((row) => {
      running += signedFunctional(row);
      ownRunning += signedOwn(row);
      const debit = row.side === 'DEBIT';
      return {
        line_id: row.lineId,
        journal_entry_id: row.entry.id,
        entry_number: row.entry.entryNumber,
        entry_type: row.entry.entryType,
        posting_date: wireOfIso(row.postingDate),
        branch_id: row.branchId,
        debit: debit ? wireUnits(row.functional) : ZERO,
        credit: debit ? ZERO : wireUnits(row.functional),
        narrative: row.entry.narrative,
        source_module: row.line.sourceModule,
        subledger_reference: row.line.subledgerReference,
        running_balance_signed: wireUnits(running),
        account_currency_debit: debit ? wireUnits(row.own) : ZERO,
        account_currency_credit: debit ? ZERO : wireUnits(row.own),
        account_currency_running_balance_signed: wireUnits(ownRunning),
      };
    });

    const last = page[page.length - 1];
    const nextCursor =
      remaining.length > size && last !== undefined
        ? sealLedgerCursor({
            ...scope,
            afterDate: last.postingDate,
            afterLineId: last.lineId,
            balance: wireUnits(running),
            ownBalance: wireUnits(ownRunning),
            recordedThrough: recordedNow,
          })
        : null;

    sendJson(context.res, 200, {
      account_id: account.id,
      account_code: account.code,
      account_name: account.name,
      account_class: account.accountClass,
      branch_id: branchId,
      from_date: wireOfIso(from),
      to_date: wireOfIso(to),
      functional_currency_code: GREENFIELD_FUNCTIONAL_CURRENCY,
      account_currency_code: account.currencyCode,
      opening_signed: openingSigned,
      account_currency_opening_signed: openingOwn,
      movements,
      closing_signed: last === undefined ? openingSigned : wireUnits(running),
      account_currency_closing_signed: last === undefined ? openingOwn : wireUnits(ownRunning),
      next_cursor: nextCursor,
    });
  }),

  route('GET', '/api/v1/accounting/gl-accounts/:account_id/balance', (context) => {
    const access = reportAccess(context);
    const { query, state } = context;
    const accountId = accountIdParam(context);
    const branchId = uuidParam(query, 'branch_id');

    requireReportView(access, branchId);
    requireBranchInOrganisation(access, branchId);
    const account = findAccount(state, accountId);
    const asOf = businessDateIsoOf(state, access.organisation.id);
    if (asOf === null) throw businessDateUnavailable();

    const net = netOf(
      rowsOf(state)
        .filter(onBranch(branchId))
        .filter((row) => row.accountId === account.id && row.postingDate <= asOf),
    );
    sendJson(context.res, 200, {
      account_id: account.id,
      branch_id: branchId,
      as_of_date: wireOfIso(asOf),
      functional_currency_code: GREENFIELD_FUNCTIONAL_CURRENCY,
      balance_signed: figure(net.count, net.signed),
      account_currency_code: account.currencyCode,
      account_currency_balance_signed: figure(net.count, net.ownSigned),
    });
  }),
];
