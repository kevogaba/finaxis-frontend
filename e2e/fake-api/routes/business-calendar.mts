import { randomUUID } from 'node:crypto';
import {
  branchVisibility,
  canSee,
  mutationVisibility,
  requireAuthority,
  requireBranchPermission,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeBusinessCalendarClosure, FakeMarketHoliday, RunState } from '../state.mts';

/**
 * The tenant business calendar (platform #507, V62; `docs/api/foundation-api.md`, "Business Calendar
 * (#507)"). Mirrors the platform's answers, status codes and check order: the three reads and the
 * five closure mutations (propose, approve, reject, withdraw, cancel).
 *
 * Order, as the platform runs it. The context (`requireContext`) comes first. Then the binding of
 * the request: a path's `closure_id` that is not a UUID, a query date or enum that is malformed
 * or impossible (31-02-2026), a window that ends before it starts, a body that does not parse, or
 * a blank reason is `400` before any check. Then the route's own gate, which a branch-scoped
 * holder passes where it holds the code at one of its ACTIVE branches (a holder nowhere is `403`
 * naming the code). Then the tenant context, the lookup, the business rules and, for a mutation,
 * the idempotency key: a replay answers the first result.
 *
 * A closure a branch-scoped caller may not see is the same unnamed `403 forbidden` as an unknown
 * one; only a tenant-wide holder learns it is unknown (`404`).
 */

const VIEW = 'business_calendar.view';
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'CANCELLED'] as const;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WIRE_DATE = /^(\d{2})-(\d{2})-(\d{4})$/;

/**
 * Whether a day exists in its month: the platform parses `dd-MM-yyyy` strictly, so 31-02-2026 is
 * refused as a date that is not there, not read as 03-03-2026.
 */
export function isRealDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** A `dd-MM-yyyy` query date as the fake's ISO form; a malformed or impossible one is a 400. */
export function dateParam(query: URLSearchParams, name: string): string | undefined {
  const raw = query.get(name);
  if (raw === null || raw === '') return undefined;
  const match = WIRE_DATE.exec(raw);
  if (!match || !isRealDate(Number(match[3]), Number(match[2]), Number(match[1]))) {
    throw problem(400, 'invalid_parameter', `The ${name} parameter must be a date as dd-MM-yyyy.`);
  }
  return `${match[3]}-${match[2]}-${match[1]}`;
}

/** A date window's end before its start is a 400 `invalid_parameter` (the controller's own check). */
export function requireWindow(from: string | undefined, to: string | undefined): void {
  if (from !== undefined && to !== undefined && to < from) {
    throw problem(
      400,
      'invalid_parameter',
      'The to parameter must fall on or after the from parameter.',
    );
  }
}

/** An enum query value: absent or blank is no filter; any other value outside its set is a 400. */
function statusParam(query: URLSearchParams): (typeof STATUSES)[number] | undefined {
  const raw = query.get('status');
  if (raw === null || raw === '') return undefined;
  const match = STATUSES.find((value) => value === raw);
  if (match === undefined) throw problem(400, 'invalid_parameter', 'Invalid status.');
  return match;
}

/** A UUID query value: absent or blank is no filter; a malformed one is a 400. */
function uuidParam(query: URLSearchParams, name: string): string | undefined {
  const raw = query.get(name);
  if (raw === null || raw === '') return undefined;
  if (!UUID_PATTERN.test(raw)) throw problem(400, 'invalid_parameter', `Invalid ${name}.`);
  return raw;
}

/** ISO to the platform's `dd-MM-yyyy`. */
export function wireDate(iso: string): string {
  const [year = '', month = '', day = ''] = iso.split('-');
  return `${day}-${month}-${year}`;
}

/**
 * Where the caller holds the view, after the tenant-context check and before any page bound. A
 * caller holding it nowhere is refused naming it (the platform's `requireView`).
 */
function visibilityOf(access: AccessContext): BranchVisibility {
  requireTenantContext(access);
  const visibility = branchVisibility(access, VIEW);
  if (visibility !== 'all' && visibility.size === 0) {
    throw problem(403, 'forbidden', `Missing permission: ${VIEW}.`);
  }
  return visibility;
}

/** The market the tenant's holidays are read by: its bound pack's, which the fake keeps as the country. */
function marketOf(access: AccessContext): string {
  return access.organisation.countryCode;
}

/** The wire shape (`ClosureResponse`): the closure's date as `dd-MM-yyyy`, its instants as stored. */
function wireClosure(closure: FakeBusinessCalendarClosure) {
  return {
    id: closure.id,
    branch_id: closure.branchId,
    closure_date: wireDate(closure.closureDate),
    reason: closure.reason,
    status: closure.status,
    proposed_by: closure.proposedBy,
    proposed_at: closure.proposedAt,
    decided_by: closure.decidedBy,
    decided_at: closure.decidedAt,
    decision_reason: closure.decisionReason,
    cancelled_by: closure.cancelledBy,
    cancelled_at: closure.cancelledAt,
    cancellation_reason: closure.cancellationReason,
  };
}

/** The wire shape (`MarketHolidayResponse`). */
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

function closuresOf(access: AccessContext): FakeBusinessCalendarClosure[] {
  return (access.state.businessCalendarClosures ?? []).filter(
    (closure) => closure.organisationId === access.organisation.id,
  );
}

/** Date then id, ascending: the platform's order for both lists. */
function byDateThenId<T extends { id: string }>(date: (item: T) => string) {
  return (a: T, b: T) => date(a).localeCompare(date(b)) || a.id.localeCompare(b.id);
}

function listHolidays(context: RouteContext) {
  const access = requireContext(context);
  const { query } = context;
  const from = dateParam(query, 'from');
  const to = dateParam(query, 'to');
  requireWindow(from, to);
  visibilityOf(access);
  const market = marketOf(access);
  const matching = (access.state.marketHolidays ?? [])
    .filter(
      (holiday) =>
        holiday.marketCode === market &&
        holiday.status === 'ACTIVE' &&
        (from === undefined || holiday.holidayDate >= from) &&
        (to === undefined || holiday.holidayDate <= to),
    )
    .sort(byDateThenId((holiday: FakeMarketHoliday) => holiday.holidayDate));
  sendJson(context.res, 200, pageOf(matching.map(wireHoliday), query));
}

function listClosures(context: RouteContext) {
  const access = requireContext(context);
  const { query } = context;
  const branchId = uuidParam(query, 'branch_id');
  const status = statusParam(query);
  const from = dateParam(query, 'from');
  const to = dateParam(query, 'to');
  requireWindow(from, to);
  const visibility = visibilityOf(access);
  const matching = closuresOf(access)
    .filter(
      (closure) =>
        // A tenant-wide closure closes the branches too, so every branch holder sees it.
        (closure.branchId === null || canSee(visibility, closure.branchId)) &&
        (branchId === undefined || closure.branchId === branchId) &&
        (status === undefined || closure.status === status) &&
        (from === undefined || closure.closureDate >= from) &&
        (to === undefined || closure.closureDate <= to),
    )
    .sort(byDateThenId((closure: FakeBusinessCalendarClosure) => closure.closureDate));
  sendJson(context.res, 200, pageOf(matching.map(wireClosure), query));
}

/** A path id that is not a UUID is the platform's typed-path refusal, before any check. */
function closureIdOf(context: RouteContext): string {
  const id = context.params.closure_id ?? '';
  if (!UUID_PATTERN.test(id)) throw problem(400, 'invalid_parameter', 'Invalid closure_id.');
  return id;
}

function getClosure(context: RouteContext) {
  const access = requireContext(context);
  const closureId = closureIdOf(context);
  const visibility = visibilityOf(access);
  const closure = closuresOf(access).find((candidate) => candidate.id === closureId);
  if (
    closure === undefined ||
    (closure.branchId !== null && !canSee(visibility, closure.branchId))
  ) {
    // Only a tenant-wide holder learns that the id is unknown (the platform's `unseen`).
    if (visibility === 'all') throw problem(404, 'resource_not_found', 'No closure has this id.');
    throw problem(403, 'forbidden', 'You are not permitted to perform this action.');
  }
  sendJson(context.res, 200, wireClosure(closure));
}

// --- Mutations ----------------------------------------------------------------------------------

const PROPOSE = 'business_calendar.propose';
const APPROVE = 'business_calendar.approve';
const PROPOSE_KEYS = ['branch_id', 'closure_date', 'reason'];
const CLOSURE_DATE = /^(\d{2})-(\d{2})-(\d{4})$/;
const REASON_MAX = 500;

/** A `@Valid` constraint: 400 `validation_failed`, before the route's own gate. */
function invalid(): never {
  throw problem(400, 'validation_failed', 'Validation failed.');
}

/** A blank reason is the DTO's `@NotBlank`: 400, before any gate. Its length is the service's. */
function bodyReason(body: Record<string, unknown>): string {
  const reason = stringField(body, 'reason', { required: false });
  if (reason === null || reason.trim() === '') invalid();
  return reason;
}

/** A code-point count, the unit the platform bounds a reason by. */
function reasonTooLong(reason: string): boolean {
  return Array.from(reason).length > REASON_MAX;
}

/** A closure's date and its window's year bound: the platform's 422 outside years 1 to 9999. */
function withinCalendar(iso: string): boolean {
  return iso >= '0001-01-01' && iso <= '9999-12-31';
}

/** The business date as ISO, or the platform's 409 when the tenant has none. */
function businessDateNow(state: RunState, organisation: string): string {
  const today = businessDateOf(state, organisation);
  if (today === null) {
    throw problem(409, 'lifecycle.business_calendar_business_date_missing', 'No business date.');
  }
  return today;
}

/** A closure must fall after the business date (the platform's 422, decision H). */
function requireAfterBusinessDate(state: RunState, organisation: string, closureDate: string) {
  if (closureDate <= businessDateNow(state, organisation)) {
    throw problem(
      422,
      'lifecycle.business_calendar_closure_date_not_future',
      'The closure must fall after the business date.',
    );
  }
}

/** The scope an APPROVED closure holds for its date: an approved closure already covers it. */
function approvedExists(
  access: AccessContext,
  branchId: string | null,
  closureDate: string,
  exceptId?: string,
): boolean {
  return closuresOf(access).some(
    (closure) =>
      closure.status === 'APPROVED' &&
      closure.branchId === branchId &&
      closure.closureDate === closureDate &&
      closure.id !== exceptId,
  );
}

/** The closure an act names, found through the authorised lookup (ADR 0030 point 6). */
function lockDecidable(
  access: AccessContext,
  closureId: string,
  permission: string,
): FakeBusinessCalendarClosure {
  const visibility = mutationVisibility(access, permission);
  if (visibility !== 'all' && visibility.size === 0) {
    throw problem(403, 'forbidden', `Missing permission: ${VIEW}.`);
  }
  const closure = closuresOf(access).find((candidate) => candidate.id === closureId);
  if (closure === undefined) {
    if (visibility === 'all') throw problem(404, 'resource_not_found', 'No closure has this id.');
    throw problem(403, 'forbidden', 'You are not permitted to perform this action.');
  }
  const decidable =
    closure.branchId === null ? visibility === 'all' : canSee(visibility, closure.branchId);
  if (!decidable) throw problem(403, 'forbidden', 'You are not permitted to perform this action.');
  return closure;
}

function requireStatus(
  closure: FakeBusinessCalendarClosure,
  from: FakeBusinessCalendarClosure['status'],
): void {
  if (closure.status !== from) {
    throw from === 'PENDING'
      ? problem(
          409,
          'lifecycle.business_calendar_closure_not_pending',
          'The closure is not pending.',
        )
      : problem(
          409,
          'lifecycle.business_calendar_closure_not_approved',
          'The closure is not approved.',
        );
  }
}

function refuseProposer(closure: FakeBusinessCalendarClosure, access: AccessContext): void {
  if (closure.proposedBy === access.claims.userId) {
    throw problem(
      403,
      'lifecycle.business_calendar_closure_self_decision',
      'The proposer may not decide this closure.',
    );
  }
}

function refuseReasonTooLong(reason: string): void {
  if (reasonTooLong(reason)) {
    throw problem(
      422,
      'lifecycle.business_calendar_reason_too_long',
      'The reason is longer than 500 characters.',
    );
  }
}

/** A body's `branch_id`: absent or null is the whole institution; a malformed id is a 400. */
function branchIdOf(body: Record<string, unknown>): string | undefined {
  const value = stringField(body, 'branch_id', { required: false });
  if (value === null) return undefined;
  if (!UUID_PATTERN.test(value)) throw problem(400, 'invalid_json', 'Malformed request body.');
  return value;
}

/**
 * A closure's date from its `dd-MM-yyyy` body field. The platform binds the body with the same
 * strict pattern, so a malformed or impossible date is an unreadable body (400 `invalid_json`).
 */
function bodyDate(body: Record<string, unknown>): string {
  const value = stringField(body, 'closure_date', { required: true });
  const match = value === null ? null : CLOSURE_DATE.exec(value);
  if (!match || !isRealDate(Number(match[3]), Number(match[2]), Number(match[1]))) {
    throw problem(400, 'invalid_json', 'Malformed request body.');
  }
  return `${match[3]}-${match[2]}-${match[1]}`;
}

/**
 * Proposes a closure: the DTO's shape, the permission (named, at the branch or tenant-wide), the
 * branch of the tenant, the reason's length, the date, the approved and the pending conflicts.
 */
async function proposeClosure(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  const raw = await readBody(context.req);
  const body = objectBody(raw, PROPOSE_KEYS);
  const branchId = branchIdOf(body);
  const closureDate = bodyDate(body);
  const reason = bodyReason(body);
  requireAuthority(access, [PROPOSE]);
  requireTenantContext(access);
  if (branchId === undefined) requirePermission(access, PROPOSE);
  else requireBranchPermission(access, PROPOSE, branchId);
  sendIdempotentWith(context, raw, () => {
    const organisation = access.organisation.id;
    if (
      branchId !== undefined &&
      !access.state.branches.some(
        (branch) => branch.id === branchId && branch.organisationId === organisation,
      )
    ) {
      throw problem(404, 'resource_not_found', 'No branch has this id.');
    }
    refuseReasonTooLong(reason);
    if (!withinCalendar(closureDate)) {
      throw problem(
        422,
        'lifecycle.business_calendar_date_out_of_range',
        'The date is out of range.',
      );
    }
    requireAfterBusinessDate(context.state, organisation, closureDate);
    if (approvedExists(access, branchId ?? null, closureDate)) {
      throw problem(
        409,
        'lifecycle.business_calendar_closure_already_approved',
        'Approved already.',
      );
    }
    const pending = closuresOf(access).some(
      (closure) =>
        closure.status === 'PENDING' &&
        closure.branchId === (branchId ?? null) &&
        closure.closureDate === closureDate,
    );
    if (pending) {
      throw problem(409, 'lifecycle.business_calendar_closure_pending_exists', 'Pending already.');
    }
    const closure: FakeBusinessCalendarClosure = {
      id: randomUUID(),
      organisationId: organisation,
      branchId: branchId ?? null,
      closureDate,
      reason,
      status: 'PENDING',
      proposedBy: access.claims.userId,
      proposedAt: new Date().toISOString(),
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      cancelledBy: null,
      cancelledAt: null,
      cancellationReason: null,
    };
    context.state.businessCalendarClosures = [
      ...(context.state.businessCalendarClosures ?? []),
      closure,
    ];
    return { status: 201, body: wireClosure(closure) };
  });
}

/** The approver's decision on a PENDING closure: approve, then the date and the conflict. */
async function approveClosure(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  const closureId = closureIdOf(context);
  await readBody(context.req);
  requireAuthority(access, [APPROVE]);
  requireTenantContext(access);
  sendIdempotentWith(context, {}, () => {
    const closure = lockDecidable(access, closureId, APPROVE);
    requireStatus(closure, 'PENDING');
    refuseProposer(closure, access);
    requireAfterBusinessDate(context.state, access.organisation.id, closure.closureDate);
    if (approvedExists(access, closure.branchId, closure.closureDate, closure.id)) {
      throw problem(
        409,
        'lifecycle.business_calendar_closure_already_approved',
        'Approved already.',
      );
    }
    Object.assign(closure, {
      status: 'APPROVED',
      decidedBy: access.claims.userId,
      decidedAt: new Date().toISOString(),
    });
    return { status: 200, body: wireClosure(closure) };
  });
}

/** Rejects a PENDING closure: the reason is the DTO's, the length the service's, after the gates. */
async function rejectClosure(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  const closureId = closureIdOf(context);
  const raw = await readBody(context.req);
  const reason = bodyReason(objectBody(raw, ['reason']));
  requireAuthority(access, [APPROVE]);
  requireTenantContext(access);
  sendIdempotentWith(context, raw, () => {
    const closure = lockDecidable(access, closureId, APPROVE);
    requireStatus(closure, 'PENDING');
    refuseProposer(closure, access);
    refuseReasonTooLong(reason);
    Object.assign(closure, {
      status: 'REJECTED',
      decidedBy: access.claims.userId,
      decidedAt: new Date().toISOString(),
      decisionReason: reason,
    });
    return { status: 200, body: wireClosure(closure) };
  });
}

/** Withdraws a PENDING closure, for its proposer only. */
async function withdrawClosure(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  const closureId = closureIdOf(context);
  await readBody(context.req);
  requireAuthority(access, [PROPOSE]);
  requireTenantContext(access);
  sendIdempotentWith(context, {}, () => {
    const closure = lockDecidable(access, closureId, PROPOSE);
    requireStatus(closure, 'PENDING');
    if (closure.proposedBy !== access.claims.userId) {
      throw problem(
        403,
        'lifecycle.business_calendar_closure_not_proposer',
        'Only the proposer may withdraw this closure.',
      );
    }
    Object.assign(closure, {
      status: 'WITHDRAWN',
      decidedBy: access.claims.userId,
      decidedAt: new Date().toISOString(),
    });
    return { status: 200, body: wireClosure(closure) };
  });
}

/** Cancels an APPROVED closure before its date, with a reason; the proposer may not. */
async function cancelClosure(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  const closureId = closureIdOf(context);
  const raw = await readBody(context.req);
  const reason = bodyReason(objectBody(raw, ['reason']));
  requireAuthority(access, [APPROVE]);
  requireTenantContext(access);
  sendIdempotentWith(context, raw, () => {
    const closure = lockDecidable(access, closureId, APPROVE);
    requireStatus(closure, 'APPROVED');
    refuseProposer(closure, access);
    refuseReasonTooLong(reason);
    requireAfterBusinessDate(context.state, access.organisation.id, closure.closureDate);
    Object.assign(closure, {
      status: 'CANCELLED',
      cancelledBy: access.claims.userId,
      cancelledAt: new Date().toISOString(),
      cancellationReason: reason,
    });
    return { status: 200, body: wireClosure(closure) };
  });
}

export const businessCalendarRoutes: Route[] = [
  route('GET', '/api/v1/tenant/business-calendar/holidays', listHolidays),
  route('GET', '/api/v1/tenant/business-calendar/closures', listClosures),
  route('GET', '/api/v1/tenant/business-calendar/closures/:closure_id', getClosure),
  route('POST', '/api/v1/tenant/business-calendar/closures', proposeClosure),
  route('POST', '/api/v1/tenant/business-calendar/closures/:closure_id/approve', approveClosure),
  route('POST', '/api/v1/tenant/business-calendar/closures/:closure_id/reject', rejectClosure),
  route('POST', '/api/v1/tenant/business-calendar/closures/:closure_id/withdraw', withdrawClosure),
  route('POST', '/api/v1/tenant/business-calendar/closures/:closure_id/cancel', cancelClosure),
];
