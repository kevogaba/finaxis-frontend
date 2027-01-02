import { randomUUID } from 'node:crypto';
import {
  PLATFORM_ORGANISATION_ID,
  holdsRole,
  requireAssignSelf,
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import {
  instantKey,
  objectBody,
  pageOf,
  problem,
  readBody,
  sendJson,
  stringField,
} from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { businessDateOf as businessDateStateOf } from './fiscal-calendar.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeAuthorityLimit, RunState } from '../state.mts';

/**
 * The tenant's authority limits (platform #508, V63; `docs/api/foundation-api.md`, "Authority
 * Limits (#508)"). Mirrors the platform's answers, status codes and check order. Task 1 serves the
 * two reads; the mutations follow in task 2.
 *
 * Order, as the platform runs it: the context (`requireContext`), then the query's binding (an
 * unknown filter value or a malformed id is `400 invalid_parameter` before any check), then the
 * tenant context (`getTenantCaller`), then the view (`authority_limit.view`, named), then for the
 * list the page bounds (`invalid_parameter`), and for the record the lookup (`resource_not_found`).
 */

const SUBJECT_TYPES = ['ROLE', 'USER'] as const;
const OPERATION_CLASSES = [
  'JOURNAL_APPROVE',
  'JOURNAL_REVERSE',
  'CASH_TRANSFER',
  'TELLER_RECEIPT',
  'TELLER_PAYOUT',
  'LOAN_APPROVE',
  'LOAN_WAIVE',
] as const;
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED'] as const;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An enum query value: absent or blank is no filter; any other value outside its set is a 400. */
function enumParam<T extends string>(
  query: URLSearchParams,
  name: string,
  values: readonly T[],
): T | undefined {
  const raw = query.get(name);
  if (raw === null || raw === '') return undefined;
  const match = values.find((value) => value === raw);
  if (match === undefined) throw problem(400, 'invalid_parameter', `Invalid ${name}.`);
  return match;
}

/** A UUID query value: absent or blank is no filter; a malformed one is a 400. */
function uuidParam(query: URLSearchParams, name: string): string | undefined {
  const raw = query.get(name);
  if (raw === null || raw === '') return undefined;
  if (!UUID_PATTERN.test(raw)) throw problem(400, 'invalid_parameter', `Invalid ${name}.`);
  return raw;
}

/** ISO to the platform's `dd-MM-yyyy` business date. */
function businessDateOf(iso: string): string {
  const [year = '', month = '', day = ''] = iso.split('-');
  return `${day}-${month}-${year}`;
}

/**
 * A decimal string as micro-units (six places), in BigInt: the platform's `NUMERIC(23, 6)` compared
 * exactly. Never `Number`: a limit of 17 digits and six decimals loses precision as a float. The
 * input is a non-negative decimal (the proposal's pattern, or a journal's functional amount).
 */
export function micros(amount: string): bigint {
  const [whole = '0', fraction = ''] = amount.split('.');
  return BigInt(whole) * MICROS_PER_UNIT + BigInt(fraction.padEnd(6, '0').slice(0, 6));
}

/** Micro-units as the six-decimal string the wire carries. */
function sixDecimals(value: bigint): string {
  const whole = value / MICROS_PER_UNIT;
  return `${whole}.${(value % MICROS_PER_UNIT).toString().padStart(6, '0')}`;
}

const MICROS_PER_UNIT = BigInt(1_000_000);

/** Whether a window reaches [from]: open-ended, or its last day is on or after it. */
function windowReaches(limit: Pick<FakeAuthorityLimit, 'effectiveTo'>, from: string): boolean {
  return limit.effectiveTo === null || limit.effectiveTo >= from;
}

/** The wire shape (`AuthorityLimitResponse`): the stored amount at six decimals, instants in UTC. */
function wire(limit: FakeAuthorityLimit) {
  return {
    id: limit.id,
    subject_type: limit.subjectType,
    role_id: limit.roleId,
    user_id: limit.userId,
    operation_class: limit.operationClass,
    currency_code: limit.currencyCode,
    max_amount: limit.maxAmount,
    effective_from: businessDateOf(limit.effectiveFrom),
    effective_to: limit.effectiveTo === null ? null : businessDateOf(limit.effectiveTo),
    status: limit.status,
    proposed_by: limit.proposedBy,
    proposed_at: limit.proposedAt,
    decided_by: limit.decidedBy,
    decided_at: limit.decidedAt,
    decision_reason: limit.decisionReason,
    row_version: limit.rowVersion,
  };
}

/** The tenant's limits of the caller's organisation, after the platform's tenant-context check. */
function limitsOf(access: AccessContext): FakeAuthorityLimit[] {
  return (access.state.authorityLimits ?? []).filter(
    (limit) => limit.organisationId === access.organisation.id,
  );
}

/** Authorises a read the way the service does: the tenant context, then the named view. */
function requireView(access: AccessContext): void {
  requireTenantContext(access);
  requirePermission(access, 'authority_limit.view');
}

function listLimits(context: RouteContext) {
  const access = requireContext(context);
  const { query } = context;
  const subjectType = enumParam(query, 'subject_type', SUBJECT_TYPES);
  const roleId = uuidParam(query, 'role_id');
  const userId = uuidParam(query, 'user_id');
  const operationClass = enumParam(query, 'operation_class', OPERATION_CLASSES);
  const status = enumParam(query, 'status', STATUSES);
  requireView(access);
  const matching = limitsOf(access)
    .filter(
      (limit) =>
        (subjectType === undefined || limit.subjectType === subjectType) &&
        (roleId === undefined || limit.roleId === roleId) &&
        (userId === undefined || limit.userId === userId) &&
        (operationClass === undefined || limit.operationClass === operationClass) &&
        (status === undefined || limit.status === status),
    )
    .sort((a, b) => instantKey(b.proposedAt).localeCompare(instantKey(a.proposedAt)));
  sendJson(context.res, 200, pageOf(matching.map(wire), query));
}

// --- Mutations ----------------------------------------------------------------------------------

const CURRENCY = /^[A-Z]{3}$/;
const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const WIRE_DATE = /^\d{2}-\d{2}-\d{4}$/;
const PROPOSE_KEYS = [
  'subject_type',
  'role_id',
  'user_id',
  'operation_class',
  'currency_code',
  'max_amount',
  'effective_from',
  'effective_to',
];

type Subject = Pick<
  FakeAuthorityLimit,
  'subjectType' | 'roleId' | 'userId' | 'operationClass' | 'currencyCode'
>;

/** `dd-MM-yyyy` to ISO `yyyy-MM-dd`, the form the fake keeps dates in. */
function isoOfWire(value: string): string {
  const [day = '', month = '', year = ''] = value.split('-');
  return `${year}-${month}-${day}`;
}

/** A wire date in the body, or the malformed-body refusal the platform's Jackson gives. */
function wireDateField(
  body: Record<string, unknown>,
  key: string,
  required: boolean,
): string | null {
  const value = stringField(body, key, { required });
  if (value === null) return null;
  if (!WIRE_DATE.test(value)) throw problem(400, 'invalid_json', 'Malformed request body.');
  return isoOfWire(value);
}

/** A `@Valid` constraint: 400 `validation_failed`, before the route's own gate. */
function invalid(): never {
  throw problem(400, 'validation_failed', 'Validation failed.');
}

/** The platform organisation holds no tenant limits (the service's first check, 403). */
function refusePlatform(access: AccessContext): void {
  if (access.organisation.id === PLATFORM_ORGANISATION_ID) {
    throw problem(
      403,
      'iam.authority_limit_platform_organisation',
      'The platform organisation holds no tenant authority limits.',
    );
  }
}

/** Whether two limits share a subject, act and currency: the key a pending row and a predecessor use. */
function sameKey(limit: FakeAuthorityLimit, subject: Subject): boolean {
  return (
    limit.subjectType === subject.subjectType &&
    limit.roleId === subject.roleId &&
    limit.userId === subject.userId &&
    limit.operationClass === subject.operationClass &&
    limit.currencyCode === subject.currencyCode
  );
}

/** The day before an ISO date. */
function dayBefore(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/** Whether the subject is the caller's own access: the user, or a role the caller holds. */
function subjectIsCaller(access: AccessContext, subject: Subject): boolean {
  if (subject.subjectType === 'USER') return subject.userId === access.claims.userId;
  return subject.roleId !== null && holdsRole(access, subject.roleId);
}

/** The latest-starting APPROVED limit of the same key: the one a successor follows. */
function latestApproved(state: RunState, organisation: string, subject: Subject) {
  return (state.authorityLimits ?? [])
    .filter(
      (limit) =>
        limit.organisationId === organisation &&
        limit.status === 'APPROVED' &&
        sameKey(limit, subject),
    )
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))[0];
}

/**
 * The limit a journal act is judged by (ADR 0060 Q11): a USER limit replaces every ROLE limit;
 * otherwise the highest ROLE limit the caller holds. Only APPROVED limits in force on `today`.
 */
export function limitFor(
  access: AccessContext,
  operationClass: FakeAuthorityLimit['operationClass'],
  currencyCode: string,
  today: string,
): FakeAuthorityLimit | undefined {
  const inForce = limitsOf(access).filter(
    (limit) =>
      limit.status === 'APPROVED' &&
      limit.operationClass === operationClass &&
      limit.currencyCode === currencyCode &&
      limit.effectiveFrom <= today &&
      (limit.effectiveTo === null || limit.effectiveTo >= today),
  );
  const user = inForce.find(
    (limit) => limit.subjectType === 'USER' && limit.userId === access.claims.userId,
  );
  if (user !== undefined) return user;
  return inForce
    .filter(
      (limit) =>
        limit.subjectType === 'ROLE' && limit.roleId !== null && holdsRole(access, limit.roleId),
    )
    .sort((a, b) => compareMicros(b.maxAmount, a.maxAmount))[0];
}

/** Orders two decimal amounts exactly: negative when [a] is the smaller. */
function compareMicros(a: string, b: string): number {
  const left = micros(a);
  const right = micros(b);
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/** A journal's functional total: the debit side, as the platform judges an act (ADR 0060 W5). */
export function functionalDebitTotal(
  lines: readonly { side: string; amount: string; functionalAmount?: string | null }[],
): string {
  const total = lines
    .filter((line) => line.side === 'DEBIT')
    .reduce((sum, line) => sum + micros(line.functionalAmount ?? line.amount), BigInt(0));
  return sixDecimals(total);
}

/**
 * The journal act over the caller's limit is refused 403, naming the class and never the amount
 * (ADR 0060 W5). `amount` is the act's functional amount as a decimal string.
 */
export function requireWithinLimit(
  access: AccessContext,
  operationClass: 'JOURNAL_APPROVE' | 'JOURNAL_REVERSE',
  amount: string,
  currencyCode: string,
  today: string,
): void {
  const limit = limitFor(access, operationClass, currencyCode, today);
  if (limit !== undefined && compareMicros(amount, limit.maxAmount) > 0) {
    throw problem(
      403,
      'accounting.authority_limit_exceeded',
      'The amount is above your authority limit for this act.',
    );
  }
}

/**
 * The proposal's checks, in the platform's order (`AuthorityLimitService.propose`): the calendar's
 * year bounds, the subject's shape (no lookup), the self rule (`user.assign_self`, before any
 * lookup of the subject), the subject's own lookup, the functional currency, the window, the
 * business date, then the predecessor. Runs after the controller's gates (permission and platform
 * organisation), so a caller without the code is never told about the subject.
 */
function checkProposal(
  state: RunState,
  access: AccessContext,
  proposal: ProposalFields,
  window: { from: string; to: string | null },
): Subject {
  const organisation = access.organisation.id;
  const subject = subjectOf(proposal);
  requireAssignSelf(access, subjectIsCaller(access, subject));
  if (subject.subjectType === 'ROLE') {
    const role = state.roles.find(
      (candidate) => candidate.id === subject.roleId && candidate.organisationId === organisation,
    );
    if (!role) throw problem(404, 'resource_not_found', 'No role has this id.');
    if (role.status === 'ARCHIVED') {
      throw problem(409, 'iam.authority_limit_role_archived', 'The role is archived.');
    }
  } else {
    const member = state.memberships.find(
      (row) =>
        row.organisationId === organisation &&
        row.userId === subject.userId &&
        row.status !== 'REVOKED',
    );
    if (!member) {
      throw problem(422, 'iam.authority_limit_user_not_member', 'The user is not a member.');
    }
  }
  if (subject.currencyCode !== access.organisation.baseCurrencyCode) {
    throw problem(
      422,
      'iam.authority_limit_currency_not_functional',
      'Not the functional currency.',
    );
  }
  if (window.to !== null && window.to < window.from) {
    throw problem(422, 'iam.authority_limit_window_invalid', 'The window ends before it starts.');
  }
  const today = businessDateStateOf(state, organisation);
  if (today === null) {
    throw problem(409, 'iam.authority_limit_business_date_missing', 'No business date.');
  }
  if (window.from < today) {
    throw problem(422, 'iam.authority_limit_effective_from_past', 'The start is before today.');
  }
  requireStartsAfterPredecessor(latestApproved(state, organisation, subject), window.from);
  return subject;
}

/**
 * The predecessor rule (`AuthorityLimitChecks.requireStartsAfterPredecessor`): a successor starts
 * strictly after the approved limit it follows, when that limit's window still reaches its start.
 * A predecessor that ended before the start does not constrain it.
 */
function requireStartsAfterPredecessor(
  predecessor: FakeAuthorityLimit | undefined,
  from: string,
): void {
  if (predecessor === undefined || !windowReaches(predecessor, from)) return;
  if (from <= predecessor.effectiveFrom) {
    throw problem(422, 'iam.authority_limit_starts_before_predecessor', 'The start is too early.');
  }
}

/** A date's year is 1 to 9999 (the platform's calendar bound, `CalendarDateBounds`); ISO text orders. */
function withinCalendar(iso: string): boolean {
  return iso >= '0001-01-01' && iso <= '9999-12-31';
}

/** The subject the proposal names, by its type, as the platform reads it. */
function subjectOf(proposal: ProposalFields): Subject {
  return {
    subjectType: proposal.subjectType,
    roleId: proposal.subjectType === 'ROLE' ? proposal.roleId : null,
    userId: proposal.subjectType === 'USER' ? proposal.userId : null,
    operationClass: proposal.operationClass,
    currencyCode: proposal.currencyCode,
  };
}

/** The proposal's fields after the request's own validation (the `@Valid` DTO, before any gate). */
interface ProposalFields {
  subjectType: 'ROLE' | 'USER';
  roleId: string | null;
  userId: string | null;
  operationClass: 'JOURNAL_APPROVE' | 'JOURNAL_REVERSE';
  currencyCode: string;
  maxAmount: string;
  from: string;
  to: string | null;
}

/**
 * Validates the proposal body the way the platform's `@Valid` request DTO does: shape and pattern
 * only. The subject's naming (which id its type takes) is the service's check, after the gates.
 */
function proposalOf(raw: unknown): ProposalFields {
  const body = objectBody(raw, PROPOSE_KEYS);
  const subjectType = stringField(body, 'subject_type', { required: true });
  const operationClass = stringField(body, 'operation_class', { required: true });
  const currencyCode = stringField(body, 'currency_code', { required: true });
  const maxAmount = stringField(body, 'max_amount', { required: true });
  if (subjectType !== 'ROLE' && subjectType !== 'USER') invalid();
  if (operationClass !== 'JOURNAL_APPROVE' && operationClass !== 'JOURNAL_REVERSE') invalid();
  if (currencyCode === null || !CURRENCY.test(currencyCode)) invalid();
  if (maxAmount === null || !AMOUNT.test(maxAmount)) invalid();
  const from = wireDateField(body, 'effective_from', true);
  const to = wireDateField(body, 'effective_to', false);
  return {
    subjectType,
    roleId: stringField(body, 'role_id', { required: false }),
    userId: stringField(body, 'user_id', { required: false }),
    operationClass,
    currencyCode,
    maxAmount,
    from: from ?? '',
    to,
  };
}

/** Whether a proposal names exactly the id its type requires (the service's shape check). */
function namesOneSubject(proposal: ProposalFields): boolean {
  return proposal.subjectType === 'ROLE'
    ? proposal.roleId !== null && proposal.userId === null
    : proposal.userId !== null && proposal.roleId === null;
}

async function proposeLimit(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  const raw = await readBody(context.req);
  const proposal = proposalOf(raw);
  requireAuthority(access, ['authority_limit.propose']);
  refusePlatform(access);
  requirePermission(access, 'authority_limit.propose');
  const organisation = access.organisation.id;
  // Replays answer the stored proposal before any check, as the platform's idempotency does.
  sendIdempotentWith(context, raw, () => {
    const window = { from: proposal.from, to: proposal.to };
    if (!withinCalendar(window.from) || (window.to !== null && !withinCalendar(window.to))) {
      throw problem(422, 'iam.authority_limit_window_invalid', 'The window is invalid.');
    }
    if (!namesOneSubject(proposal)) {
      throw problem(422, 'iam.authority_limit_subject_invalid', 'The subject is invalid.');
    }
    const subject = checkProposal(context.state, access, proposal, window);
    const pending = (context.state.authorityLimits ?? []).some(
      (limit) => limit.status === 'PENDING' && sameKey(limit, subject),
    );
    if (pending) {
      throw problem(409, 'iam.authority_limit_pending_exists', 'A pending limit already exists.');
    }
    const limit: FakeAuthorityLimit = {
      id: randomUUID(),
      organisationId: organisation,
      ...subject,
      maxAmount: sixDecimals(micros(proposal.maxAmount)),
      effectiveFrom: window.from,
      effectiveTo: window.to,
      status: 'PENDING',
      proposedBy: access.claims.userId,
      proposedAt: new Date().toISOString(),
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      rowVersion: 0,
    };
    context.state.authorityLimits = [...(context.state.authorityLimits ?? []), limit];
    return { status: 201, body: wire(limit) };
  });
}

/** Finds the limit a decision names: unknown or another tenant's is 404. */
function limitOf(access: AccessContext, limitId: string): FakeAuthorityLimit {
  const limit = limitsOf(access).find((candidate) => candidate.id === limitId);
  if (!limit) throw problem(404, 'resource_not_found', 'No authority limit has this id.');
  return limit;
}

function requirePending(limit: FakeAuthorityLimit): void {
  if (limit.status !== 'PENDING') {
    throw problem(409, 'iam.authority_limit_not_pending', 'The limit is not pending.');
  }
}

function refuseProposer(limit: FakeAuthorityLimit, access: AccessContext): void {
  if (limit.proposedBy === access.claims.userId) {
    throw problem(
      403,
      'iam.authority_limit_self_decision',
      'The proposer may not decide their own limit.',
    );
  }
}

/** Approve: the proposer is refused, the self rule, the business date, then the supersession. */
async function approveLimit(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  const limitId = context.params.limit_id ?? '';
  await readBody(context.req);
  requireAuthority(access, ['authority_limit.approve']);
  refusePlatform(access);
  requirePermission(access, 'authority_limit.approve');
  sendIdempotentWith(context, {}, () => {
    const limit = limitOf(access, limitId);
    requirePending(limit);
    refuseProposer(limit, access);
    const subject: Subject = limit;
    requireAssignSelf(access, subjectIsCaller(access, subject));
    const today = businessDateStateOf(context.state, access.organisation.id);
    if (today === null) {
      throw problem(409, 'iam.authority_limit_business_date_missing', 'No business date.');
    }
    if (limit.effectiveFrom < today) {
      throw problem(422, 'iam.authority_limit_effective_from_past', 'The start is before today.');
    }
    const predecessor = latestApproved(context.state, access.organisation.id, subject);
    requireStartsAfterPredecessor(predecessor, limit.effectiveFrom);
    if (predecessor !== undefined && windowReaches(predecessor, limit.effectiveFrom)) {
      predecessor.effectiveTo = dayBefore(limit.effectiveFrom);
      predecessor.status = 'SUPERSEDED';
      predecessor.rowVersion += 1;
    }
    Object.assign(limit, {
      status: 'APPROVED',
      decidedBy: access.claims.userId,
      decidedAt: new Date().toISOString(),
      rowVersion: limit.rowVersion + 1,
    });
    return { status: 200, body: wire(limit) };
  });
}

/** Reject: the permission, the reason, the pending limit, then the proposer refusal. */
async function rejectLimit(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  const limitId = context.params.limit_id ?? '';
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['reason']);
  const reason = stringField(body, 'reason', { required: false });
  requireAuthority(access, ['authority_limit.approve']);
  refusePlatform(access);
  requirePermission(access, 'authority_limit.approve');
  sendIdempotentWith(context, raw, () => {
    if (reason === null || reason.trim() === '') {
      throw problem(422, 'iam.authority_limit_reason_required', 'A reason is required.');
    }
    if (Array.from(reason).length > 500) {
      throw problem(422, 'iam.authority_limit_reason_too_long', 'The reason is too long.');
    }
    const limit = limitOf(access, limitId);
    requirePending(limit);
    refuseProposer(limit, access);
    Object.assign(limit, {
      status: 'REJECTED',
      decidedBy: access.claims.userId,
      decidedAt: new Date().toISOString(),
      decisionReason: reason,
      rowVersion: limit.rowVersion + 1,
    });
    return { status: 200, body: wire(limit) };
  });
}

/** Withdraw: the proposer's permission, the pending limit, then the proposer only. */
async function withdrawLimit(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  const limitId = context.params.limit_id ?? '';
  await readBody(context.req);
  requireAuthority(access, ['authority_limit.propose']);
  refusePlatform(access);
  requirePermission(access, 'authority_limit.propose');
  sendIdempotentWith(context, {}, () => {
    const limit = limitOf(access, limitId);
    requirePending(limit);
    if (limit.proposedBy !== access.claims.userId) {
      throw problem(403, 'iam.authority_limit_not_proposer', 'Only the proposer may withdraw.');
    }
    Object.assign(limit, {
      status: 'WITHDRAWN',
      decidedBy: access.claims.userId,
      decidedAt: new Date().toISOString(),
      rowVersion: limit.rowVersion + 1,
    });
    return { status: 200, body: wire(limit) };
  });
}

export const authorityLimitRoutes: Route[] = [
  route('GET', '/api/v1/tenant/authority-limits', listLimits),
  route('POST', '/api/v1/tenant/authority-limits', proposeLimit),
  route('POST', '/api/v1/tenant/authority-limits/:limit_id/approve', approveLimit),
  route('POST', '/api/v1/tenant/authority-limits/:limit_id/reject', rejectLimit),
  route('POST', '/api/v1/tenant/authority-limits/:limit_id/withdraw', withdrawLimit),
  route('GET', '/api/v1/tenant/authority-limits/:limit_id', (context) => {
    const access = requireContext(context);
    requireView(access);
    const limit = limitsOf(access).find((candidate) => candidate.id === context.params.limit_id);
    if (!limit) throw problem(404, 'resource_not_found', 'No authority limit has this id.');
    sendJson(context.res, 200, wire(limit));
  }),
];
