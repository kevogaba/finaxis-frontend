import { randomUUID } from 'node:crypto';
import {
  actorRef,
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { recordAuditEvent } from '../audit-log.mts';
import {
  objectBody,
  problem,
  type ProblemError,
  readBody,
  sendJson,
  sendNoContent,
  stringField,
  UUID,
} from '../http.mts';
import type { Violation } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { ACCOUNTING_SCENARIO_IDS } from '../scenarios.mts';
import { closePreviewWire, postYearEndClose, retainedEarningsOf } from '../year-end.mts';
import type {
  FakeCloseEvidence,
  FakeCloseRequest,
  FakeFiscalPeriod,
  FakeFiscalYear,
  RunState,
} from '../state.mts';

/**
 * The fiscal calendar (`FiscalCalendarController`, `FiscalPeriodController`, contract §C). Offset
 * pages (`ApiPage`, §A.2), so the list routes answer `page` metadata and a page past the end is
 * empty. Dates are `dd-MM-yyyy` on the wire and ISO inside the fake.
 *
 * Seed (per run, on the first calendar call; ids from the exported helpers):
 * - `FY2005`…`FY2025`: twelve calendar-month periods each, all `LOCKED`, closed by the controller
 *   and locked by all-roles; each has close evidence.
 * - `FY2026`: twelve monthly periods. January is `LOCKED` (closed by the controller). February to
 *   July are `CLOSED`: February to June by the controller, July by all-roles (its totals are
 *   `98765432109876543.210000`). August and September are `OPEN`; October to December are `FUTURE`.
 *   August has two close requests: `closeRequestSeedId(1)` `REJECTED` (requested by the controller,
 *   decided by all-roles) and `closeRequestSeedId(2)` `PENDING` (requested by the controller at
 *   `+03:00`), so August's pending request is the newest row of its history.
 *   In the year-end scenarios (`RunState.atYearEnd`) August to November are `CLOSED` by the controller,
 *   December is `OPEN`, and there are no close requests.
 * - `FY2027`: twelve `FUTURE` periods.
 * - `FY2028`: undivided (`01-01-2028` to `31-12-2028`), no periods.
 *
 * The run's business date is `07-09-2026` (the tenant's), so August has ended and September has not.
 * The year-end scenarios are at `05-01-2027`. Closing a year's last period posts its closing journals
 * (year-end.mts).
 * Two scenarios turn the maker-checker switch for period close on (`accounting-close-approval-as-*`).
 */

const DAY_MS = 86_400_000;
const MAX_PERIOD_DAYS = 366;
const MAX_YEAR_DAYS = 371;
const MAX_PERIODS = 53;
const CODE_MAX = 32;
const NAME_MAX = 100;
const REASON_MAX = 500;
const DEFAULT_PAGE_SIZE = 25;
const WIRE_DATE = /^\d{2}-\d{2}-\d{4}$/;
const STATUSES: readonly string[] = ['FUTURE', 'OPEN', 'CLOSED', 'LOCKED'];
const MONTHS: readonly string[] = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const pad2 = (n: number): string => String(n).padStart(2, '0');
const pad4 = (n: number): string => String(n).padStart(4, '0');
const pad12 = (n: number): string => String(n).padStart(12, '0');

/** The id of the seeded fiscal year `year` (for example 2026). */
export const fiscalYearSeedId = (year: number): string =>
  `e5000000-0000-4000-8000-00000000${String(year)}`;

/** The id of the seeded period `n` (1 to 12) of the seeded year `year`. */
export const fiscalPeriodSeedId = (year: number, n: number): string =>
  `e6000000-0000-4000-8000-0000${String(year)}${pad4(n)}`;

/** The id of the seeded close request `n` (1 or 2, both on August 2026). */
export const closeRequestSeedId = (n: number): string => `e7000000-0000-4000-8000-${pad12(n)}`;

const PERIOD_CLOSE_KEY = 'require_maker_checker_for_period_close';
const SEED_CONTROLLER = ACCOUNTING_SCENARIO_IDS.members.controller.user;
const SEED_ALL_ROLES = ACCOUNTING_SCENARIO_IDS.members.allRoles.user;

// --- Dates -----------------------------------------------------------------------------------

const msOf = (iso: string): number => Date.parse(`${iso}T00:00:00Z`);
const isoOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const addDays = (iso: string, days: number): string => isoOf(msOf(iso) + days * DAY_MS);
const dayCount = (start: string, end: string): number =>
  Math.round((msOf(end) - msOf(start)) / DAY_MS) + 1;
/** The last day of `month` (1 to 12) of `year`. */
const lastDayOf = (year: number, month: number): string => isoOf(Date.UTC(year, month, 0));
export const wireOf = (iso: string): string =>
  `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
const isoFromWire = (wire: string): string =>
  `${wire.slice(6, 10)}-${wire.slice(3, 5)}-${wire.slice(0, 2)}`;
const monthName = (month: number): string => MONTHS[month - 1] ?? '';

// --- The run's calendar ----------------------------------------------------------------------

interface Calendar {
  years: FakeFiscalYear[];
  periods: FakeFiscalPeriod[];
  requests: FakeCloseRequest[];
  evidence: Map<string, FakeCloseEvidence>;
}

function seedCalendar(atYearEnd: boolean): Calendar {
  const years: FakeFiscalYear[] = [];
  const periods: FakeFiscalPeriod[] = [];
  const requests: FakeCloseRequest[] = [];
  const evidence = new Map<string, FakeCloseEvidence>();
  const ordinary = (period: FakeFiscalPeriod): FakeCloseEvidence => ({
    periodStart: period.startDate,
    periodEnd: period.endDate,
    businessDate: addDays(period.endDate, 1),
    debitTotal: '1250000.000000',
    creditTotal: '1250000.000000',
    accountsMoved: 14,
    periodEndOverridden: false,
    accountsRevalued: 0,
  });

  for (let year = 2005; year <= 2028; year += 1) {
    const undivided = year === 2028;
    years.push({
      id: fiscalYearSeedId(year),
      code: `FY${String(year)}`,
      name: `Fiscal year ${String(year)}`,
      startDate: `${String(year)}-01-01`,
      endDate: `${String(year)}-12-31`,
    });
    if (undivided) continue;
    for (let n = 1; n <= 12; n += 1) {
      const period: FakeFiscalPeriod = {
        id: fiscalPeriodSeedId(year, n),
        fiscalYearId: fiscalYearSeedId(year),
        number: n,
        name: `${monthName(n)} ${String(year)}`,
        startDate: `${String(year)}-${pad2(n)}-01`,
        endDate: lastDayOf(year, n),
        status: 'FUTURE',
      };
      if (year < 2026) {
        period.status = 'LOCKED';
        period.lastClosedBy = SEED_CONTROLLER;
      } else if (year === 2026) {
        if (n === 1) {
          period.status = 'LOCKED';
          period.lastClosedBy = SEED_CONTROLLER;
        } else if (n <= 7) {
          period.status = 'CLOSED';
          period.lastClosedBy = n === 7 ? SEED_ALL_ROLES : SEED_CONTROLLER;
        } else if (atYearEnd && n < 12) {
          period.status = 'CLOSED';
          period.lastClosedBy = SEED_CONTROLLER;
        } else if (atYearEnd || n <= 9) {
          period.status = 'OPEN';
        }
      }
      if (period.status === 'LOCKED' || period.status === 'CLOSED') {
        const record = ordinary(period);
        if (period.id === fiscalPeriodSeedId(2026, 7)) {
          record.debitTotal = '98765432109876543.210000';
          record.creditTotal = '98765432109876543.210000';
        }
        evidence.set(period.id, record);
      }
      periods.push(period);
    }
  }

  const august = fiscalPeriodSeedId(2026, 8);
  requests.push(
    {
      id: closeRequestSeedId(1),
      fiscalPeriodId: august,
      status: 'REJECTED',
      closeBeforePeriodEnd: false,
      requestReason: 'August books complete',
      requestedBy: SEED_CONTROLLER,
      requestedAt: '2026-09-01T08:00:00Z',
      decidedBy: SEED_ALL_ROLES,
      decidedAt: '2026-09-01T10:00:00Z',
      decisionReason: 'Bank reconciliation not attached',
      rowVersion: 2,
    },
    {
      id: closeRequestSeedId(2),
      fiscalPeriodId: august,
      status: 'PENDING',
      closeBeforePeriodEnd: false,
      requestReason: 'August reconciled',
      requestedBy: SEED_CONTROLLER,
      requestedAt: '2026-09-02T08:00:00+03:00',
      decisionReason: null,
      rowVersion: 1,
    },
  );
  return { years, periods, requests: atYearEnd ? [] : requests, evidence };
}

/** The run's calendar, seeded on the first call (its fields are absent until then). */
export function calendarOf(state: RunState): Calendar {
  if (state.fiscalYears === undefined) {
    const seeded = seedCalendar(state.atYearEnd === true);
    state.fiscalYears = seeded.years;
    state.fiscalPeriods = seeded.periods;
    state.closeRequests = seeded.requests;
    state.closeEvidence = seeded.evidence;
  }
  return {
    years: state.fiscalYears,
    periods: state.fiscalPeriods ?? [],
    requests: state.closeRequests ?? [],
    evidence: state.closeEvidence ?? new Map<string, FakeCloseEvidence>(),
  };
}

/** The run's fiscal period with this id. */
export const findFiscalPeriod = (state: RunState, id: string): FakeFiscalPeriod | undefined =>
  calendarOf(state).periods.find((period) => period.id === id);

/** The run's fiscal period whose dates cover `isoDate` (ISO), or undefined when none does. Read by a
 * manual-journal approval to find the period it posts into (contract E.4). */
export function fiscalPeriodCovering(
  state: RunState,
  isoDate: string,
): FakeFiscalPeriod | undefined {
  return calendarOf(state).periods.find(
    (period) => period.startDate <= isoDate && isoDate <= period.endDate,
  );
}

/** The tenant's business date as ISO, or null when the run has none. */
export function businessDateOf(state: RunState, organisationId: string): string | null {
  const row = state.businessDates.find((candidate) => candidate.organisationId === organisationId);
  return row === undefined ? null : isoFromWire(row.date);
}

// --- Wire shapes -----------------------------------------------------------------------------

const periodWire = (period: FakeFiscalPeriod) => ({
  id: period.id,
  fiscal_year_id: period.fiscalYearId,
  number: period.number,
  name: period.name,
  start_date: wireOf(period.startDate),
  end_date: wireOf(period.endDate),
  status: period.status,
  closed_by: null as ReturnType<typeof actorRef>,
});

/** `FiscalYearStatusResponse`, derived on every read (never stored). */
function yearStatusWire(cal: Calendar, year: FakeFiscalYear) {
  const periods = cal.periods.filter((period) => period.fiscalYearId === year.id);
  const coveredDays = periods.reduce(
    (total, period) => total + dayCount(period.startDate, period.endDate),
    0,
  );
  const yearDays = dayCount(year.startDate, year.endDate);
  const byStatus = Object.fromEntries(
    STATUSES.map((status) => [status, periods.filter((period) => period.status === status).length]),
  );
  const fullyDivided = periods.length > 0 && coveredDays === yearDays;
  return {
    period_count: periods.length,
    covered_days: coveredDays,
    year_days: yearDays,
    fully_divided: fullyDivided,
    closed: fullyDivided && (byStatus.FUTURE ?? 0) === 0 && (byStatus.OPEN ?? 0) === 0,
    locked: fullyDivided && (byStatus.LOCKED ?? 0) === periods.length,
    periods_by_status: byStatus,
  };
}

const yearWire = (cal: Calendar, year: FakeFiscalYear) => ({
  id: year.id,
  code: year.code,
  name: year.name,
  start_date: wireOf(year.startDate),
  end_date: wireOf(year.endDate),
  status: yearStatusWire(cal, year),
});

const requestWire = (request: FakeCloseRequest) => ({
  id: request.id,
  fiscal_period_id: request.fiscalPeriodId,
  status: request.status,
  close_before_period_end: request.closeBeforePeriodEnd,
  request_reason: request.requestReason,
  requested_by: request.requestedBy,
  requested_at: request.requestedAt,
  decided_by: request.decidedBy ?? null,
  decided_at: request.decidedAt ?? null,
  decision_reason: request.decisionReason,
  row_version: request.rowVersion,
});

const evidenceWire = (evidence: FakeCloseEvidence) => ({
  period_start: wireOf(evidence.periodStart),
  period_end: wireOf(evidence.periodEnd),
  business_date: wireOf(evidence.businessDate),
  debit_total: evidence.debitTotal,
  credit_total: evidence.creditTotal,
  accounts_moved: evidence.accountsMoved,
  period_end_overridden: evidence.periodEndOverridden,
  accounts_revalued: evidence.accountsRevalued,
});

// --- Problems --------------------------------------------------------------------------------

const invalidJson = () => problem(400, 'invalid_json', 'Malformed request body.');
const validationFailed = (violations: Violation[]) =>
  problem(400, 'validation_failed', 'Validation failed.', violations);
const invalidId = () => problem(400, 'invalid_parameter', 'The id is not valid.');
const notFound = () =>
  problem(404, 'accounting.fiscal_period_not_found', 'Fiscal period not found.');
const requestNotFound = () =>
  problem(404, 'accounting.fiscal_period_close_request_not_found', 'Close request not found.');
const reasonRequired = () =>
  problem(422, 'accounting.fiscal_period_reason_required', 'A reason is required for this change.');
const reasonTooLong = (code: string) =>
  problem(422, code, 'The reason is longer than 500 characters.');
const transitionNotAllowed = () =>
  problem(409, 'accounting.fiscal_period_transition_not_allowed', 'The transition is not allowed.');
const locked = () =>
  problem(409, 'accounting.fiscal_period_locked', 'The fiscal period is locked.');
const periodSelfApproval = () =>
  problem(
    403,
    'accounting.fiscal_period_self_approval',
    'The person who closed this period cannot make this change.',
  );
const requiresApproval = () =>
  problem(
    409,
    'accounting.fiscal_period_close_requires_approval',
    'This tenant closes periods by request and approval.',
  );
const requestPending = () =>
  problem(
    409,
    'accounting.fiscal_period_close_request_pending',
    'A close request is already pending for this period.',
  );
const requestNotPending = () =>
  problem(
    409,
    'accounting.fiscal_period_close_request_not_pending',
    'The close request is not pending.',
  );
const closeSelfApproval = () =>
  problem(
    403,
    'accounting.fiscal_period_close_self_approval',
    'The person who asked for this close cannot decide it.',
  );
const notTheRequester = () =>
  problem(
    403,
    'accounting.fiscal_period_close_not_the_requester',
    'Only the person who asked for this close can withdraw it.',
  );
const notEnded = () =>
  problem(409, 'accounting.fiscal_period_not_ended', 'The period has not ended yet.');
const previousNotClosed = () =>
  problem(409, 'accounting.fiscal_period_previous_not_closed', 'An earlier period is not closed.');
const retainedEarningsMissing = () =>
  problem(
    409,
    'accounting.retained_earnings_account_missing',
    'The tenant has no active retained earnings account.',
  );
const yearClosed = () =>
  problem(409, 'accounting.fiscal_year_closed', 'The fiscal year is closed.');
const yearFollowedByClosedYear = () =>
  problem(
    409,
    'accounting.fiscal_year_followed_by_closed_year',
    'A later fiscal year has closed periods.',
  );
const businessDateUnavailable = () =>
  problem(409, 'accounting.business_date_unavailable', 'The business date is not available.');
const codeTaken = () =>
  problem(409, 'accounting.fiscal_year_code_taken', 'A fiscal year with this code exists.');
const overlaps = () =>
  problem(409, 'accounting.fiscal_year_overlaps', 'The fiscal year overlaps another year.');
const identityInvalid = () =>
  problem(422, 'accounting.fiscal_year_identity_invalid', 'The fiscal year code is not valid.');
const boundsInvalid = () =>
  problem(422, 'accounting.fiscal_calendar_bounds_invalid', 'The calendar bounds are not valid.');
const periodCountInvalid = () =>
  problem(
    422,
    'accounting.fiscal_calendar_period_count_invalid',
    'A fiscal year is divided into between 1 and 53 periods.',
  );
const notContiguous = () =>
  problem(422, 'accounting.fiscal_period_not_contiguous', 'The periods are not contiguous.');
const periodTooLong = () =>
  problem(422, 'accounting.fiscal_period_too_long', 'A period is longer than 366 days.');
const yearTooLong = () =>
  problem(422, 'accounting.fiscal_year_too_long', 'A fiscal year is longer than 371 days.');
const nameInvalid = () =>
  problem(422, 'accounting.fiscal_period_name_invalid', 'The period name is not valid.');
const outsideYear = () =>
  problem(422, 'accounting.fiscal_period_outside_year', 'The period is outside the fiscal year.');
const yearPageInvalid = () =>
  problem(422, 'accounting.fiscal_calendar_page_invalid', 'The page or size is out of range.');
const historyPageInvalid = () =>
  problem(422, 'accounting.history_page_invalid', 'The page or size is out of range.');

// --- Parsing ---------------------------------------------------------------------------------

function calendarAccess(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  return access;
}

/** A route's gate: its own check, then the code tenant-wide with its views (`requirePermission`). */
function gate(context: RouteContext, permission: string): AccessContext {
  const access = calendarAccess(context);
  requireAuthority(access, [permission]);
  requirePermission(access, permission);
  return access;
}

function idParam(context: RouteContext, key: string): string {
  const id = context.params[key] ?? '';
  if (!UUID.test(id)) throw invalidId();
  return id.toLowerCase();
}

function wholeNumber(query: URLSearchParams, name: string, fallback: number): number {
  const raw = query.get(name);
  if (raw === null) return fallback;
  if (!/^-?[0-9]+$/.test(raw)) throw problem(400, 'invalid_parameter', `Invalid ${name}.`);
  return Number(raw);
}

/** `page` (zero-based, default 0) and `size` (1 to 100, default 25); out of range is `invalid`. */
function pageParams(
  query: URLSearchParams,
  invalid: () => ReturnType<typeof problem>,
): { number: number; size: number } {
  const number = wholeNumber(query, 'page', 0);
  const size = wholeNumber(query, 'size', DEFAULT_PAGE_SIZE);
  if (number < 0 || size < 1 || size > 100) throw invalid();
  return { number, size };
}

/** An `ApiPage` of `items`, already in order, mapped by `wire`. */
function pageWire<T>(
  items: readonly T[],
  { number, size }: { number: number; size: number },
  wire: (item: T) => unknown,
) {
  const start = number * size;
  return {
    items: items.slice(start, start + size).map(wire),
    page: {
      number,
      size,
      total_items: items.length,
      total_pages: Math.ceil(items.length / size),
      has_next: start + size < items.length,
      has_previous: number > 0,
    },
  };
}

/** A wire date (`dd-MM-yyyy`) as ISO; anything else, or a date that does not exist, is refused. */
function dateField(value: unknown, field: string): string {
  if (value === undefined || value === null) {
    throw validationFailed([{ field, code: 'NotNull', message: 'must not be null' }]);
  }
  const pattern = typeof value === 'string' && WIRE_DATE.test(value);
  const iso = pattern ? isoFromWire(value) : '';
  const ms = pattern ? msOf(iso) : Number.NaN;
  if (!pattern || Number.isNaN(ms) || isoOf(ms) !== iso) {
    throw validationFailed([{ field, code: 'Pattern', message: 'must be a date as dd-MM-yyyy' }]);
  }
  return iso;
}

function integerField(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw validationFailed([{ field, code: 'Type', message: 'must be an integer' }]);
  }
  return value;
}

function booleanField(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    throw validationFailed([{ field, code: 'Type', message: 'must be a boolean' }]);
  }
  return value;
}

function textField(value: unknown, field: string, max: number, invalid: () => Error): string {
  if (typeof value !== 'string') {
    throw validationFailed([{ field, code: 'NotNull', message: 'must not be null' }]);
  }
  if (value.trim() === '' || Array.from(value).length > max) throw invalid();
  return value;
}

/** The maker-checker switch for period close: on only for the stored literal `"true"`. */
function periodCloseSwitch(state: RunState, access: AccessContext): string | undefined {
  return state.tenantSettings.find(
    (row) => row.organisationId === access.organisation.id && row.key === PERIOD_CLOSE_KEY,
  )?.value;
}

/** An optional body: absent is `{}`, otherwise only the listed keys (`ApiJsonCodec`). */
async function optionalBody(
  context: RouteContext,
  keys: readonly string[],
): Promise<Record<string, unknown>> {
  const raw = await readBody(context.req);
  return raw === undefined ? {} : objectBody(raw, keys);
}

/** A reason: absent or blank is refused with `code`; longer than 500 characters is refused too. */
function reasonOf(body: Record<string, unknown>, tooLongCode: string): string {
  const reason = stringField(body, 'reason', { required: false });
  if (reason !== null && Array.from(reason).length > REASON_MAX) throw reasonTooLong(tooLongCode);
  if (reason === null || reason.trim() === '') throw reasonRequired();
  return reason;
}

// --- The layout planner ----------------------------------------------------------------------

interface PlannedPeriod {
  name: string | null;
  startDate: string;
  endDate: string;
}

interface Plan {
  startDate: string;
  endDate: string;
  periods: PlannedPeriod[];
}

const LAYOUT_KEYS: readonly string[] = [
  'kind',
  'start_year',
  'start_month',
  'start_date',
  'end_date',
  'pattern',
  'fifty_third_week',
  'periods',
];

/** Which layout fields each kind uses, and which of those it needs (contract §C.2). */
const LAYOUTS: Readonly<Record<string, { used: readonly string[]; required: readonly string[] }>> =
  {
    CALENDAR_MONTHS: {
      used: ['start_year', 'start_month'],
      required: ['start_year', 'start_month'],
    },
    WEEK_PATTERN: {
      used: ['start_date', 'pattern', 'fifty_third_week'],
      required: ['start_date', 'pattern'],
    },
    EXPLICIT: { used: ['periods'], required: ['periods'] },
    UNDIVIDED: { used: ['start_date', 'end_date'], required: ['start_date', 'end_date'] },
  };

/** The four-week and thirteen-period patterns, in weeks per period. */
const WEEK_PATTERNS: Readonly<Record<string, readonly number[]>> = {
  FOUR_FOUR_FIVE: [4, 4, 5, 4, 4, 5, 4, 4, 5, 4, 4, 5],
  THIRTEEN_FOUR_WEEK: Array.from({ length: 13 }, () => 4),
};

/** The layout's periods and bounds (`FiscalCalendarPlanner`), each check in the order it runs. */
function planLayout(code: string, value: unknown): Plan {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw validationFailed([{ field: 'layout', code: 'NotNull', message: 'must not be null' }]);
  }
  const layout = value as Record<string, unknown>;
  const unknown = Object.keys(layout).find((key) => !LAYOUT_KEYS.includes(key));
  if (unknown !== undefined) throw invalidJson();
  const kind = layout.kind;
  const spec = typeof kind === 'string' && Object.hasOwn(LAYOUTS, kind) ? LAYOUTS[kind] : undefined;
  if (spec === undefined) {
    throw validationFailed([
      { field: 'layout.kind', code: 'Enum', message: 'must be a layout kind' },
    ]);
  }
  const present = (key: string) => layout[key] !== undefined && layout[key] !== null;
  for (const key of LAYOUT_KEYS) {
    if (key !== 'kind' && present(key) && !spec.used.includes(key)) {
      throw validationFailed([
        { field: key, code: 'Unexpected', message: 'is not used by this kind' },
      ]);
    }
  }
  for (const key of spec.required) {
    if (!present(key)) {
      throw validationFailed([{ field: key, code: 'NotNull', message: 'must not be null' }]);
    }
  }

  if (kind === 'CALENDAR_MONTHS') {
    const startYear = integerField(layout.start_year, 'start_year');
    const startMonth = integerField(layout.start_month, 'start_month');
    if (startYear < 1900 || startYear > 2200) throw boundsInvalid();
    if (startMonth < 1 || startMonth > 12) {
      throw validationFailed([{ field: 'start_month', code: 'Range', message: 'must be 1 to 12' }]);
    }
    const periods = Array.from({ length: 12 }, (_, index): PlannedPeriod => {
      const offset = startMonth - 1 + index;
      const year = startYear + Math.floor(offset / 12);
      const month = (offset % 12) + 1;
      return {
        name: `${monthName(month)} ${String(year)}`,
        startDate: `${String(year)}-${pad2(month)}-01`,
        endDate: lastDayOf(year, month),
      };
    });
    return bounded(periods);
  }

  if (kind === 'WEEK_PATTERN') {
    const startDate = dateField(layout.start_date, 'start_date');
    const named = typeof layout.pattern === 'string' ? layout.pattern : '';
    const pattern = Object.hasOwn(WEEK_PATTERNS, named) ? WEEK_PATTERNS[named] : undefined;
    if (pattern === undefined) {
      throw validationFailed([
        { field: 'pattern', code: 'Enum', message: 'must be a week pattern' },
      ]);
    }
    const longLast = present('fifty_third_week')
      ? booleanField(layout.fifty_third_week, 'fifty_third_week')
      : false;
    const extra = longLast ? 1 : 0;
    let cursor = startDate;
    const periods = pattern.map((weeks, index): PlannedPeriod => {
      const weeksHere = index === pattern.length - 1 ? weeks + extra : weeks;
      const endDate = addDays(cursor, weeksHere * 7 - 1);
      const planned = { name: `${code} P${String(index + 1)}`, startDate: cursor, endDate };
      cursor = addDays(endDate, 1);
      return planned;
    });
    return bounded(periods);
  }

  if (kind === 'EXPLICIT') {
    const raw: unknown = layout.periods;
    if (!Array.isArray(raw)) {
      throw validationFailed([{ field: 'periods', code: 'NotNull', message: 'must not be null' }]);
    }
    const rows: readonly unknown[] = raw;
    if (rows.length === 0) {
      throw validationFailed([
        { field: 'periods', code: 'Size', message: 'size must be between 1 and 53' },
      ]);
    }
    // The request DTO's @Size(max = 53) refuses this before the planner runs, as a 400.
    if (rows.length > MAX_PERIODS) {
      throw validationFailed([
        { field: 'periods', code: 'Size', message: 'size must be between 1 and 53' },
      ]);
    }
    let previousEnd: string | null = null;
    const periods = rows.map((entry, index): PlannedPeriod => {
      if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) throw invalidJson();
      const row = entry as Record<string, unknown>;
      if (Object.keys(row).some((key) => !['start_date', 'end_date', 'name'].includes(key))) {
        throw invalidJson();
      }
      const startDate = dateField(row.start_date, 'periods.start_date');
      const endDate = dateField(row.end_date, 'periods.end_date');
      if (endDate < startDate) throw boundsInvalid();
      if (previousEnd !== null && startDate !== addDays(previousEnd, 1)) throw notContiguous();
      if (dayCount(startDate, endDate) > MAX_PERIOD_DAYS) throw periodTooLong();
      previousEnd = endDate;
      const name =
        row.name === undefined || row.name === null
          ? `${code} P${String(index + 1)}`
          : textField(row.name, 'periods.name', NAME_MAX, nameInvalid);
      return { name, startDate, endDate };
    });
    return bounded(periods);
  }

  // UNDIVIDED: a year with no periods, bounded by its own two dates.
  const startDate = dateField(layout.start_date, 'start_date');
  const endDate = dateField(layout.end_date, 'end_date');
  if (endDate < startDate) throw boundsInvalid();
  if (dayCount(startDate, endDate) > MAX_YEAR_DAYS) throw yearTooLong();
  return { startDate, endDate, periods: [] };
}

/** A plan's year bounds (its first period's start to its last period's end), length-checked. */
function bounded(periods: PlannedPeriod[]): Plan {
  const first = periods[0];
  const last = periods[periods.length - 1];
  if (first === undefined || last === undefined) throw periodCountInvalid();
  if (dayCount(first.startDate, last.endDate) > MAX_YEAR_DAYS) throw yearTooLong();
  return { startDate: first.startDate, endDate: last.endDate, periods };
}

function codeOf(value: unknown): string {
  if (typeof value !== 'string') {
    throw validationFailed([{ field: 'code', code: 'NotNull', message: 'must not be null' }]);
  }
  if (value.trim() === '') {
    throw validationFailed([{ field: 'code', code: 'NotBlank', message: 'must not be blank' }]);
  }
  if (value.length > CODE_MAX) {
    throw validationFailed([
      { field: 'code', code: 'Size', message: 'size must be between 0 and 32' },
    ]);
  }
  return value;
}

// --- Routes ----------------------------------------------------------------------------------

/** An audit row for a calendar change (`entityType` names the record). */
function audit(
  state: RunState,
  access: AccessContext,
  entityType: string,
  entityId: string,
  action: string,
  reason: string | null,
): void {
  recordAuditEvent(state, access, { entityType, entityId, action, reason });
}

function yearOr404(cal: Calendar, id: string): FakeFiscalYear {
  const year = cal.years.find((candidate) => candidate.id === id);
  if (year === undefined) throw notFound();
  return year;
}

function periodOr404(cal: Calendar, id: string): FakeFiscalPeriod {
  const period = cal.periods.find((candidate) => candidate.id === id);
  if (period === undefined) throw notFound();
  return period;
}

function requestOr404(cal: Calendar, id: string): FakeCloseRequest {
  const request = cal.requests.find((candidate) => candidate.id === id);
  if (request === undefined) throw requestNotFound();
  return request;
}

const sameUser = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** The periods of a year, by start date. */
const byStart = (a: FakeFiscalPeriod, b: FakeFiscalPeriod): number =>
  a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0;

/** Every close request of a period, newest first (`requested_at`). */
function historyOf(cal: Calendar, periodId: string): FakeCloseRequest[] {
  return cal.requests
    .filter((request) => request.fiscalPeriodId === periodId)
    .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt));
}

/** The period's pending request, when there is one (at most one: `close_request_pending`). */
const pendingOf = (cal: Calendar, periodId: string): FakeCloseRequest | undefined =>
  cal.requests.find(
    (request) => request.fiscalPeriodId === periodId && request.status === 'PENDING',
  );

/** A state change needs the period OPEN: a locked period, then any other state. */
function requireOpen(period: FakeFiscalPeriod): void {
  if (period.status === 'LOCKED') throw locked();
  if (period.status !== 'OPEN') throw transitionNotAllowed();
}

/** The year whose last period this is (it ends on the year's last day), else undefined. */
const finalOf = (cal: Calendar, period: FakeFiscalPeriod): FakeFiscalYear | undefined =>
  cal.years.find((year) => year.id === period.fiscalYearId && year.endDate === period.endDate);

const isShut = (period: FakeFiscalPeriod): boolean =>
  period.status === 'CLOSED' || period.status === 'LOCKED';

/**
 * A closed year unwinds newest first: no other period of it reopens while its last one is shut, and
 * its last one does not reopen while a later year has a shut period.
 */
function requireReopenOrder(cal: Calendar, period: FakeFiscalPeriod): void {
  const year = finalOf(cal, period);
  if (year === undefined) {
    const last = cal.periods.find(
      (candidate) =>
        candidate.fiscalYearId === period.fiscalYearId && finalOf(cal, candidate) !== undefined,
    );
    if (last !== undefined && isShut(last)) throw yearClosed();
    return;
  }
  const later = cal.periods.some(
    (candidate) => candidate.startDate > year.endDate && isShut(candidate),
  );
  if (later) throw yearFollowedByClosedYear();
}

/**
 * Everything that would refuse a direct close or an approval (`FiscalPeriodCloseReadinessPolicy`),
 * in its order: the period's end, every earlier period closed, then the year's own account.
 */
function closeProblems(
  cal: Calendar,
  state: RunState,
  access: AccessContext,
  period: FakeFiscalPeriod,
  closeBeforeEnd: boolean,
): ProblemError[] {
  const today = businessDateOf(state, access.organisation.id);
  if (today === null) return [businessDateUnavailable()];
  const year = finalOf(cal, period);
  const earlierOpen = cal.periods.some(
    (candidate) =>
      candidate.startDate < period.startDate &&
      candidate.status !== 'CLOSED' &&
      candidate.status !== 'LOCKED',
  );
  return [
    ...(today <= period.endDate && (!closeBeforeEnd || year !== undefined) ? [notEnded()] : []),
    ...(earlierOpen ? [previousNotClosed()] : []),
    ...(year !== undefined && retainedEarningsOf(state) === undefined
      ? [retainedEarningsMissing()]
      : []),
  ];
}

/** The first of them refuses the close. Returns the business date. */
function requireReady(
  cal: Calendar,
  state: RunState,
  access: AccessContext,
  period: FakeFiscalPeriod,
  closeBeforeEnd: boolean,
): string {
  const [first] = closeProblems(cal, state, access, period, closeBeforeEnd);
  if (first !== undefined) throw first;
  const today = businessDateOf(state, access.organisation.id);
  if (today === null) throw businessDateUnavailable();
  return today;
}

/**
 * The close itself: the period is CLOSED, its evidence recorded for this close. A year's last period
 * first posts the year's closing journals.
 */
function closePeriod(
  cal: Calendar,
  state: RunState,
  access: AccessContext,
  period: FakeFiscalPeriod,
  today: string,
): void {
  const year = finalOf(cal, period);
  if (year !== undefined) postYearEndClose(state, year, period, access.claims.userId, today);
  period.status = 'CLOSED';
  period.lastClosedBy = access.claims.userId;
  cal.evidence.set(period.id, {
    periodStart: period.startDate,
    periodEnd: period.endDate,
    businessDate: today,
    debitTotal: '0.000000',
    creditTotal: '0.000000',
    accountsMoved: 0,
    periodEndOverridden: today <= period.endDate,
    accountsRevalued: 0,
  });
}

/**
 * Reopen (to OPEN) and lock (to LOCKED) take a CLOSED period, with a reason; the person who last
 * closed it may not make either change (contract §C.6).
 */
function lifecycle(verb: 'reopen' | 'lock', permission: string, to: 'OPEN' | 'LOCKED'): Route {
  return route('POST', `/api/v1/accounting/fiscal-periods/:period_id/${verb}`, async (context) => {
    const access = gate(context, permission);
    const cal = calendarOf(context.state);
    const period = periodOr404(cal, idParam(context, 'period_id'));
    const body = await optionalBody(context, ['reason']);
    sendIdempotent(context, body, () => {
      const reason = reasonOf(body, 'accounting.reason_too_long');
      if (period.status === 'LOCKED') throw locked();
      if (period.status !== 'CLOSED') throw transitionNotAllowed();
      if (
        period.lastClosedBy !== undefined &&
        sameUser(period.lastClosedBy, access.claims.userId)
      ) {
        throw periodSelfApproval();
      }
      if (verb === 'reopen') requireReopenOrder(cal, period);
      period.status = to;
      audit(context.state, access, 'FISCAL_PERIOD', period.id, `fiscal_period.${verb}`, reason);
      return periodWire(period);
    });
  });
}

export const fiscalCalendarRoutes: readonly Route[] = [
  route('GET', '/api/v1/accounting/fiscal-years', (context) => {
    const access = calendarAccess(context);
    requireAuthority(access, ['fiscal_period.view']);
    const cal = calendarOf(context.state);
    const params = pageParams(context.query, yearPageInvalid);
    const years = [...cal.years].sort((a, b) =>
      a.startDate < b.startDate ? 1 : a.startDate > b.startDate ? -1 : 0,
    );
    sendNamed(
      context,
      pageWire(years, params, (year) => yearWire(cal, year)),
    );
  }),

  route('GET', '/api/v1/accounting/fiscal-years/:year_id', (context) => {
    const access = calendarAccess(context);
    requireAuthority(access, ['fiscal_period.view']);
    const cal = calendarOf(context.state);
    sendNamed(context, yearWire(cal, yearOr404(cal, idParam(context, 'year_id'))));
  }),

  route('GET', '/api/v1/accounting/fiscal-years/:year_id/close-preview', (context) => {
    const access = calendarAccess(context);
    requireAuthority(access, ['fiscal_period.view']);
    const cal = calendarOf(context.state);
    const year = yearOr404(cal, idParam(context, 'year_id'));
    sendNamed(context, closePreviewWire(context.state, year));
  }),

  route('POST', '/api/v1/accounting/fiscal-years', async (context) => {
    const access = gate(context, 'fiscal_period.open');
    const body = objectBody(await readBody(context.req), ['code', 'name', 'layout']);
    sendIdempotent(
      context,
      body,
      () => {
        const code = codeOf(body.code);
        const name = textField(body.name, 'name', NAME_MAX, identityInvalid);
        const plan = planLayout(code, body.layout);
        const cal = calendarOf(context.state);
        if (cal.years.some((year) => year.code === code)) throw codeTaken();
        if (
          cal.years.some((year) => year.startDate <= plan.endDate && year.endDate >= plan.startDate)
        ) {
          throw overlaps();
        }
        const year: FakeFiscalYear = {
          id: randomUUID(),
          code,
          name,
          startDate: plan.startDate,
          endDate: plan.endDate,
        };
        cal.years.push(year);
        plan.periods.forEach((planned, index) => {
          cal.periods.push({
            id: randomUUID(),
            fiscalYearId: year.id,
            number: index + 1,
            name: planned.name ?? `${code} P${String(index + 1)}`,
            startDate: planned.startDate,
            endDate: planned.endDate,
            status: 'FUTURE',
          });
        });
        audit(context.state, access, 'FISCAL_YEAR', year.id, 'fiscal_year.create', null);
        context.res.setHeader('Location', `/api/v1/accounting/fiscal-years/${year.id}`);
        return yearWire(cal, year);
      },
      201,
    );
  }),

  route('POST', '/api/v1/accounting/fiscal-years/:year_id/periods', async (context) => {
    const access = gate(context, 'fiscal_period.open');
    const cal = calendarOf(context.state);
    const year = yearOr404(cal, idParam(context, 'year_id'));
    const body = objectBody(await readBody(context.req), ['name', 'start_date', 'end_date']);
    sendIdempotent(
      context,
      body,
      () => {
        const name = textField(body.name, 'name', NAME_MAX, nameInvalid);
        const startDate = dateField(body.start_date, 'start_date');
        const endDate = dateField(body.end_date, 'end_date');
        const periods = cal.periods
          .filter((period) => period.fiscalYearId === year.id)
          .sort(byStart);
        const last = periods[periods.length - 1];
        // The next slot: the day after the last period, or the year's start for an empty year.
        const slot = last === undefined ? year.startDate : addDays(last.endDate, 1);
        if (slot > year.endDate || startDate !== slot) throw notContiguous();
        const number = last === undefined ? 1 : last.number + 1;
        if (number > MAX_PERIODS) throw periodCountInvalid();
        if (endDate < startDate) throw boundsInvalid();
        if (dayCount(startDate, endDate) > MAX_PERIOD_DAYS) throw periodTooLong();
        if (endDate > year.endDate) throw outsideYear();
        const period: FakeFiscalPeriod = {
          id: randomUUID(),
          fiscalYearId: year.id,
          number,
          name,
          startDate,
          endDate,
          status: 'FUTURE',
        };
        cal.periods.push(period);
        audit(context.state, access, 'FISCAL_PERIOD', period.id, 'fiscal_period.add', null);
        context.res.setHeader('Location', `/api/v1/accounting/fiscal-periods/${period.id}`);
        return periodWire(period);
      },
      201,
    );
  }),

  route('GET', '/api/v1/accounting/fiscal-periods', (context) => {
    const access = calendarAccess(context);
    requireAuthority(access, ['fiscal_period.view']);
    const cal = calendarOf(context.state);
    const yearParam = context.query.get('fiscal_year_id');
    const statusParam = context.query.get('status');
    if (yearParam !== null && !UUID.test(yearParam)) throw invalidId();
    if (statusParam !== null && !STATUSES.includes(statusParam)) {
      throw problem(400, 'invalid_parameter', 'The status is not a period status.');
    }
    if (yearParam !== null) yearOr404(cal, yearParam.toLowerCase());
    const params = pageParams(context.query, yearPageInvalid);
    const listed = cal.periods
      .filter((period) => yearParam === null || period.fiscalYearId === yearParam.toLowerCase())
      .filter((period) => statusParam === null || period.status === statusParam)
      .sort(byStart);
    sendNamed(context, pageWire(listed, params, periodWire));
  }),

  route('GET', '/api/v1/accounting/fiscal-periods/:period_id', (context) => {
    const access = calendarAccess(context);
    requireAuthority(access, ['fiscal_period.view']);
    const cal = calendarOf(context.state);
    const period = periodOr404(cal, idParam(context, 'period_id'));
    sendJson(context.res, 200, {
      ...periodWire(period),
      closed_by: actorRef(access, access.organisation.id, period.lastClosedBy),
    });
  }),

  route('GET', '/api/v1/accounting/fiscal-periods/:period_id/close-evidence', (context) => {
    const access = calendarAccess(context);
    requireAuthority(access, ['fiscal_period.view']);
    const cal = calendarOf(context.state);
    const period = periodOr404(cal, idParam(context, 'period_id'));
    const evidence = cal.evidence.get(period.id);
    if (evidence === undefined) {
      sendNoContent(context.res);
      return;
    }
    sendNamed(context, evidenceWire(evidence));
  }),

  route('GET', '/api/v1/accounting/fiscal-periods/:period_id/close-readiness', (context) => {
    const access = calendarAccess(context);
    requireAuthority(access, ['fiscal_period.view']);
    const cal = calendarOf(context.state);
    const period = periodOr404(cal, idParam(context, 'period_id'));
    const early = context.query.get('before_period_end') ?? 'false';
    if (early !== 'true' && early !== 'false') {
      throw problem(400, 'invalid_parameter', 'The before_period_end parameter is not a boolean.');
    }
    requireOpen(period);
    const problems = closeProblems(cal, context.state, access, period, early === 'true').map(
      ({ problem: { code, detail } }) => ({ code, detail }),
    );
    sendJson(context.res, 200, { ready: problems.length === 0, problems });
  }),

  route('POST', '/api/v1/accounting/fiscal-periods/:period_id/open', async (context) => {
    const access = gate(context, 'fiscal_period.open');
    const cal = calendarOf(context.state);
    const period = periodOr404(cal, idParam(context, 'period_id'));
    const body = await optionalBody(context, []);
    sendIdempotent(context, body, () => {
      if (period.status === 'LOCKED') throw locked();
      if (period.status !== 'FUTURE') throw transitionNotAllowed();
      period.status = 'OPEN';
      audit(context.state, access, 'FISCAL_PERIOD', period.id, 'fiscal_period.open', null);
      return periodWire(period);
    });
  }),

  route('POST', '/api/v1/accounting/fiscal-periods/:period_id/close', async (context) => {
    const access = gate(context, 'fiscal_period.close');
    const cal = calendarOf(context.state);
    const period = periodOr404(cal, idParam(context, 'period_id'));
    const body = await optionalBody(context, ['reason', 'close_before_period_end']);
    sendIdempotent(context, body, () => {
      const reason = reasonOf(body, 'accounting.reason_too_long');
      const closeBeforeEnd =
        body.close_before_period_end === undefined || body.close_before_period_end === null
          ? false
          : booleanField(body.close_before_period_end, 'close_before_period_end');
      requireOpen(period);
      if (pendingOf(cal, period.id) !== undefined) throw requestPending();
      if (periodCloseSwitch(context.state, access) === 'true') throw requiresApproval();
      const today = requireReady(cal, context.state, access, period, closeBeforeEnd);
      closePeriod(cal, context.state, access, period, today);
      audit(context.state, access, 'FISCAL_PERIOD', period.id, 'fiscal_period.close', reason);
      return periodWire(period);
    });
  }),

  lifecycle('reopen', 'fiscal_period.reopen', 'OPEN'),
  lifecycle('lock', 'fiscal_period.lock', 'LOCKED'),

  route('POST', '/api/v1/accounting/fiscal-periods/:period_id/close-requests', async (context) => {
    const access = gate(context, 'fiscal_period.close');
    const cal = calendarOf(context.state);
    const period = periodOr404(cal, idParam(context, 'period_id'));
    const body = await optionalBody(context, ['reason', 'close_before_period_end']);
    sendIdempotent(
      context,
      body,
      () => {
        const reason = reasonOf(body, 'accounting.fiscal_period_close_reason_too_long');
        const closeBeforeEnd =
          body.close_before_period_end === undefined || body.close_before_period_end === null
            ? false
            : booleanField(body.close_before_period_end, 'close_before_period_end');
        requireOpen(period);
        if (pendingOf(cal, period.id) !== undefined) throw requestPending();
        const request: FakeCloseRequest = {
          id: randomUUID(),
          fiscalPeriodId: period.id,
          status: 'PENDING',
          closeBeforePeriodEnd: closeBeforeEnd,
          requestReason: reason,
          requestedBy: access.claims.userId,
          requestedAt: new Date().toISOString(),
          decisionReason: null,
          rowVersion: 1,
        };
        cal.requests.push(request);
        audit(
          context.state,
          access,
          'FISCAL_PERIOD',
          period.id,
          'fiscal_period.request_close',
          reason,
        );
        context.res.setHeader(
          'Location',
          `/api/v1/accounting/fiscal-period-close-requests/${request.id}`,
        );
        return requestWire(request);
      },
      201,
    );
  }),

  route('GET', '/api/v1/accounting/fiscal-periods/:period_id/close-requests', (context) => {
    const access = calendarAccess(context);
    requireAuthority(access, ['fiscal_period.view']);
    const cal = calendarOf(context.state);
    const period = periodOr404(cal, idParam(context, 'period_id'));
    const params = pageParams(context.query, historyPageInvalid);
    sendNamed(context, pageWire(historyOf(cal, period.id), params, requestWire));
  }),

  route(
    'POST',
    '/api/v1/accounting/fiscal-period-close-requests/:request_id/approve',
    async (context) => {
      const access = gate(context, 'fiscal_period.close');
      const cal = calendarOf(context.state);
      const request = requestOr404(cal, idParam(context, 'request_id'));
      const body = await optionalBody(context, []);
      sendIdempotent(context, body, () => {
        if (request.status !== 'PENDING') throw requestNotPending();
        if (sameUser(request.requestedBy, access.claims.userId)) throw closeSelfApproval();
        const period = periodOr404(cal, request.fiscalPeriodId);
        requireOpen(period);
        const today = requireReady(
          cal,
          context.state,
          access,
          period,
          request.closeBeforePeriodEnd,
        );
        closePeriod(cal, context.state, access, period, today);
        request.status = 'APPROVED';
        request.decidedBy = access.claims.userId;
        request.decidedAt = new Date().toISOString();
        request.rowVersion += 1;
        audit(
          context.state,
          access,
          'FISCAL_PERIOD',
          period.id,
          'fiscal_period.approve_close',
          null,
        );
        return periodWire(period);
      });
    },
  ),

  route(
    'POST',
    '/api/v1/accounting/fiscal-period-close-requests/:request_id/reject',
    async (context) => {
      const access = gate(context, 'fiscal_period.close');
      const cal = calendarOf(context.state);
      const request = requestOr404(cal, idParam(context, 'request_id'));
      const body = await optionalBody(context, ['reason']);
      sendIdempotent(context, body, () => {
        const reason = reasonOf(body, 'accounting.fiscal_period_close_reason_too_long');
        if (request.status !== 'PENDING') throw requestNotPending();
        if (sameUser(request.requestedBy, access.claims.userId)) throw closeSelfApproval();
        request.status = 'REJECTED';
        request.decidedBy = access.claims.userId;
        request.decidedAt = new Date().toISOString();
        request.decisionReason = reason;
        request.rowVersion += 1;
        audit(
          context.state,
          access,
          'FISCAL_PERIOD',
          request.fiscalPeriodId,
          'fiscal_period.reject_close',
          reason,
        );
        return requestWire(request);
      });
    },
  ),

  route(
    'POST',
    '/api/v1/accounting/fiscal-period-close-requests/:request_id/withdraw',
    async (context) => {
      const access = gate(context, 'fiscal_period.close');
      const cal = calendarOf(context.state);
      const request = requestOr404(cal, idParam(context, 'request_id'));
      const body = await optionalBody(context, []);
      sendIdempotent(context, body, () => {
        if (request.status !== 'PENDING') throw requestNotPending();
        if (!sameUser(request.requestedBy, access.claims.userId)) throw notTheRequester();
        request.status = 'WITHDRAWN';
        request.decidedBy = access.claims.userId;
        request.decidedAt = new Date().toISOString();
        request.rowVersion += 1;
        audit(
          context.state,
          access,
          'FISCAL_PERIOD',
          request.fiscalPeriodId,
          'fiscal_period.withdraw_close',
          null,
        );
        return requestWire(request);
      });
    },
  ),
];
