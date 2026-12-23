import { randomUUID } from 'node:crypto';
import { requireContext, requirePermission, requirePlatformContext } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeMarketHoliday, RunState } from '../state.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import {
  dateParam,
  isRealDate,
  requireWindow,
  UUID_PATTERN,
  wireDate,
} from './business-calendar.mts';

/**
 * The platform's market public holidays (platform #507, ADR 0060 Q7; `docs/api/foundation-api.md`,
 * "Platform market holidays"). Single-step: no second person.
 *
 * The order of checks mirrors the platform's:
 *
 * - A path id that is not a UUID is refused before the gate (Spring binds the path before the
 *   method's `@PreAuthorize` runs): 400 `invalid_parameter`.
 * - A create or rename body is bound and validated before the gate (`@Valid` runs at argument
 *   resolution): 400 `validation_failed` or `invalid_json`.
 * - The gate: the caller's context, then the route's permission, named when missing (403
 *   `forbidden`), and only then the platform context (`platform_context_required` for a tenant).
 *   The permission comes before the platform check because `@PreAuthorize` runs before the body.
 * - A list's filters are validated after the permission and before the platform context (the
 *   platform reads the caller's platform context in the body, after its own filter checks).
 * - Then the service's checks in the platform's order, and the idempotency key for a write.
 *
 * The future-date rule (decision I) is the one place the platform reads other tenants: a holiday can
 * be created, renamed to a new date, or cancelled only for a date after the later of the UTC day after
 * today and the greatest business date of any tenant in its market. The fake pins "today" to
 * `FAKE_TODAY` so an answer never changes with the day the run executes; the term is still exercised,
 * and a fixed day cannot rot. The platform reads the real UTC day, so the two agree only for the
 * dates a run's fixtures use.
 */

/** The fake's fixed "today" (UTC), the same day the platform's UTC-tomorrow term would read. */
export const FAKE_TODAY = '2026-12-22';

const VIEW = 'business_calendar.view';
const MANAGE = 'market_holiday.manage';
const STATUSES = ['ACTIVE', 'CANCELLED'] as const;
const MARKET_SHAPE = /^[A-Z]{2}$/;
const NAME_MAX = 200;
const SOURCE_MAX = 500;
const CREATE_KEYS = ['market_code', 'holiday_date', 'name', 'source_citation'];

/**
 * The codes the platform refuses though Intl names them: the platform checks Java's ISO 3166-1
 * list (`Locale.getISOCountries()`), which omits these reserved and exceptional codes.
 */
const NOT_COUNTRIES: ReadonlySet<string> = new Set([
  'XA',
  'XB',
  'ZZ',
  'QO',
  'EU',
  'EZ',
  'UN',
  'AC',
  'CP',
  'CQ',
  'DG',
  'EA',
  'IC',
  'TA',
  'XK',
]);
const REGIONS = new Intl.DisplayNames(['en'], { type: 'region' });

/** A market is an ISO country: two letters the runtime names, and not a reserved or exceptional code. */
function isCountry(code: string): boolean {
  return MARKET_SHAPE.test(code) && !NOT_COUNTRIES.has(code) && REGIONS.of(code) !== code;
}

/** A text is 1 to `maximum` code points and not only whitespace (the service's count). */
function isText(text: string, maximum: number): boolean {
  const length = Array.from(text).length;
  return length >= 1 && length <= maximum && text.trim() !== '';
}

function holidaysOf(state: RunState): FakeMarketHoliday[] {
  return state.marketHolidays ?? [];
}

/** The wire shape (`MarketHolidayResponse`): the date as `dd-MM-yyyy`, the instants as stored. */
function wireHoliday(holiday: FakeMarketHoliday) {
  return {
    id: holiday.id,
    market_code: holiday.marketCode,
    holiday_date: wireDate(holiday.holidayDate),
    name: holiday.name,
    source_citation: holiday.sourceCitation,
    status: holiday.status,
    created_at: holiday.createdAt,
    updated_at: holiday.updatedAt,
  };
}

/** Date then id, ascending: the platform's order for the list. */
function byDateThenId(a: FakeMarketHoliday, b: FakeMarketHoliday): number {
  return a.holidayDate.localeCompare(b.holidayDate) || a.id.localeCompare(b.id);
}

/** The day after an ISO date. */
function dayAfter(iso: string): string {
  const day = new Date(`${iso}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

/**
 * The greatest business date of any tenant in the market, or null when no tenant of it holds one.
 * Read from the run's business dates only (see the module note).
 */
function reachedIn(state: RunState, marketCode: string): string | null {
  const dates = state.organisations
    .filter((organisation) => organisation.countryCode === marketCode)
    .map((organisation) => businessDateOf(state, organisation.id))
    .filter((date): date is string => date !== null);
  return dates.length === 0 ? null : dates.reduce((a, b) => (a > b ? a : b));
}

/**
 * A holiday must fall after the later of the day after `FAKE_TODAY` and the market's reached date
 * (the platform's 422, decision I). The copy is the one the frontend's problem map shows.
 */
function requireAfterFloor(state: RunState, marketCode: string, holidayDate: string): void {
  const reached = reachedIn(state, marketCode);
  const tomorrow = dayAfter(FAKE_TODAY);
  const floor = reached !== null && reached > tomorrow ? reached : tomorrow;
  if (holidayDate <= floor) {
    throw problem(
      422,
      'lifecycle.market_holiday_date_not_future',
      "This date is too soon. A holiday must fall at least two days ahead (UTC), and after every institution's business date in this market.",
    );
  }
}

/** A path `holiday_id` that is not a UUID is refused before the gate: 400 `invalid_parameter`. */
function holidayIdOf(context: RouteContext): string {
  const id = context.params.holiday_id ?? '';
  if (!UUID_PATTERN.test(id)) throw problem(400, 'invalid_parameter', 'Invalid holiday_id.');
  return id;
}

/** The gate of a write, after its body is bound: the permission, named when missing, then the platform. */
function gate(context: RouteContext, code: string): AccessContext {
  const access = requireContext(context);
  requirePermission(access, code);
  requirePlatformContext(access);
  return access;
}

/** A `@Valid` constraint: 400 `validation_failed`, before the route's own gate. */
function invalid(): never {
  throw problem(400, 'validation_failed', 'Validation failed.');
}

/** A required, non-blank field the DTO checks with `@NotBlank`. */
function requiredText(body: Record<string, unknown>, key: string): string {
  const value = stringField(body, key, { required: false });
  if (value === null || value.trim() === '') invalid();
  return value;
}

function listHolidays(context: RouteContext): void {
  // The permission first (`@PreAuthorize`), then the filters, then the platform context.
  const access = requireContext(context);
  requirePermission(access, VIEW);
  const { query } = context;
  const rawMarket = query.get('market_code');
  // An empty `market_code` is present and malformed: 400, not "no filter".
  if (rawMarket !== null && !MARKET_SHAPE.test(rawMarket)) {
    throw problem(
      400,
      'invalid_parameter',
      'The market_code parameter must be two upper-case letters.',
    );
  }
  const market = rawMarket ?? undefined;
  const from = dateParam(query, 'from');
  const to = dateParam(query, 'to');
  requireWindow(from, to);
  const rawStatus = query.get('status');
  if (rawStatus !== null && rawStatus !== '' && !STATUSES.includes(rawStatus as never)) {
    throw problem(400, 'invalid_parameter', 'The status parameter must be ACTIVE or CANCELLED.');
  }
  const status = rawStatus === null || rawStatus === '' ? undefined : rawStatus;
  requirePlatformContext(access);
  const matching = holidaysOf(context.state)
    .filter(
      (holiday) =>
        (market === undefined || holiday.marketCode === market) &&
        (status === undefined || holiday.status === status) &&
        (from === undefined || holiday.holidayDate >= from) &&
        (to === undefined || holiday.holidayDate <= to),
    )
    .sort(byDateThenId);
  sendJson(context.res, 200, pageOf(matching.map(wireHoliday), query));
}

function getHoliday(context: RouteContext): void {
  const holidayId = holidayIdOf(context);
  const access = requireContext(context);
  requirePermission(access, VIEW);
  requirePlatformContext(access);
  const holiday = holidaysOf(context.state).find((candidate) => candidate.id === holidayId);
  if (holiday === undefined) throw problem(404, 'resource_not_found', 'No holiday has this id.');
  sendJson(context.res, 200, wireHoliday(holiday));
}

async function createHoliday(context: RouteContext): Promise<void> {
  // The binding of the body first: a JSON object of the declared keys, then the DTO's constraints.
  const raw = await readBody(context.req);
  const body = objectBody(raw, CREATE_KEYS);
  const marketCode = requiredText(body, 'market_code');
  if (!MARKET_SHAPE.test(marketCode)) invalid();
  const holidayDate = bodyDate(body);
  const name = requiredText(body, 'name');
  const sourceCitation = requiredText(body, 'source_citation');
  gate(context, MANAGE);
  sendIdempotentWith(context, raw, () => {
    const state = context.state;
    if (!isCountry(marketCode)) {
      throw problem(
        422,
        'lifecycle.market_holiday_market_invalid',
        'The market must be an ISO 3166-1 alpha-2 country code.',
      );
    }
    if (!isText(name, NAME_MAX) || !isText(sourceCitation, SOURCE_MAX)) {
      throw problem(422, 'lifecycle.market_holiday_text_invalid', "The holiday's text is invalid.");
    }
    if (holidayDate < '0001-01-01' || holidayDate > '9999-12-31') {
      throw problem(
        422,
        'lifecycle.business_calendar_date_out_of_range',
        'The date must fall in a year from 1 to 9999.',
      );
    }
    requireAfterFloor(state, marketCode, holidayDate);
    const exists = holidaysOf(state).some(
      (holiday) =>
        holiday.marketCode === marketCode &&
        holiday.holidayDate === holidayDate &&
        holiday.status === 'ACTIVE',
    );
    if (exists) {
      throw problem(
        409,
        'lifecycle.market_holiday_exists',
        'An active holiday already exists for this market and date.',
      );
    }
    const now = new Date().toISOString();
    const holiday: FakeMarketHoliday = {
      id: randomUUID(),
      marketCode,
      holidayDate,
      name,
      sourceCitation,
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };
    state.marketHolidays = [...holidaysOf(state), holiday];
    return { status: 201, body: wireHoliday(holiday) };
  });
}

/** The create body's date: required, `dd-MM-yyyy`, a real day; a malformed one is an unreadable body. */
function bodyDate(body: Record<string, unknown>): string {
  const value = stringField(body, 'holiday_date', { required: false });
  if (value === null) invalid();
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value);
  if (!match || !isRealDate(Number(match[3]), Number(match[2]), Number(match[1]))) {
    throw problem(400, 'invalid_json', 'Malformed request body.');
  }
  return `${match[3]}-${match[2]}-${match[1]}`;
}

async function renameHoliday(context: RouteContext): Promise<void> {
  const holidayId = holidayIdOf(context);
  const raw = await readBody(context.req);
  const name = requiredText(objectBody(raw, ['name']), 'name');
  gate(context, MANAGE);
  sendIdempotentWith(context, raw, () => {
    if (!isText(name, NAME_MAX)) {
      throw problem(422, 'lifecycle.market_holiday_text_invalid', "The holiday's text is invalid.");
    }
    const holiday = holidaysOf(context.state).find((candidate) => candidate.id === holidayId);
    if (holiday === undefined) throw problem(404, 'resource_not_found', 'No holiday has this id.');
    if (holiday.status !== 'ACTIVE') {
      throw problem(409, 'lifecycle.market_holiday_not_active', 'The holiday is not active.');
    }
    // A rename to the name the holiday has writes nothing, and answers the holiday as it is.
    if (holiday.name !== name) {
      holiday.name = name;
      holiday.updatedAt = new Date().toISOString();
    }
    return { status: 200, body: wireHoliday(holiday) };
  });
}

async function cancelHoliday(context: RouteContext): Promise<void> {
  const holidayId = holidayIdOf(context);
  const raw = await readBody(context.req);
  gate(context, MANAGE);
  sendIdempotentWith(context, raw, () => {
    const holiday = holidaysOf(context.state).find((candidate) => candidate.id === holidayId);
    if (holiday === undefined) throw problem(404, 'resource_not_found', 'No holiday has this id.');
    if (holiday.status !== 'ACTIVE') {
      throw problem(409, 'lifecycle.market_holiday_not_active', 'The holiday is not active.');
    }
    requireAfterFloor(context.state, holiday.marketCode, holiday.holidayDate);
    holiday.status = 'CANCELLED';
    holiday.updatedAt = new Date().toISOString();
    return { status: 200, body: wireHoliday(holiday) };
  });
}

export const marketHolidayRoutes: Route[] = [
  route('GET', '/api/v1/platform/market-holidays', listHolidays),
  route('GET', '/api/v1/platform/market-holidays/:holiday_id', getHoliday),
  route('POST', '/api/v1/platform/market-holidays', createHoliday),
  route('PATCH', '/api/v1/platform/market-holidays/:holiday_id', renameHoliday),
  route('POST', '/api/v1/platform/market-holidays/:holiday_id/cancel', cancelHoliday),
];
