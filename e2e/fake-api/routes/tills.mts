import { randomUUID } from 'node:crypto';
import {
  branchVisibility,
  canSee,
  mutationVisibility,
  requireAuthority,
  requireContext,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { recordAuditEvent } from '../audit-log.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeTill, FakeTillMovement, FakeTillSession } from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';
import { businessDateOf, wireOf } from './fiscal-calendar.mts';
import { makerCheckerRequired } from './settings.mts';

/**
 * The tills and vaults, and what a supervisor does to a day at one (platform #570 and #574, V114,
 * `TillController`, `TillSessionController`). Everything is checked at the till's branch: a reader at
 * one branch gets that branch's tills, and an unknown id is a 403 for it. Mirrors the platform's
 * status codes and check order.
 *
 * What its holder does to it is in `till-days.mts`, and the cash between tills in `cash-transfers.mts`.
 *
 * Not modelled (the fake's limits): the journal a difference posts is an id alone, and the open
 * transfers that keep a till from being closed.
 */

const TILLS = '/api/v1/tills';
export const SESSIONS = '/api/v1/till-sessions';
const VIEW = 'till.view';
const MANAGE = 'till.manage';
const SUPERVISE = 'till_session.supervise';
export const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;

export const refuse = (status: number, code: string, detail: string) =>
  problem(status, `payments.${code}`, detail);
export const notValid = () => problem(400, 'validation_failed', 'Validation failed.');
export const money = (amount: string) => Number(amount).toFixed(2);

export const tillWire = (till: FakeTill) => ({
  id: till.id,
  branch_id: till.branchId,
  code: till.code,
  name: till.name,
  kind: till.kind,
  status: till.status,
  currency_code: 'KES',
  cash_limit: till.cashLimit && money(till.cashLimit),
  cash_balance: money(till.cashBalance),
  over_limit: till.cashLimit !== null && Number(till.cashBalance) > Number(till.cashLimit),
  row_version: till.rowVersion,
});

const differenceOf = ({ counted, expected }: FakeTillSession) =>
  counted === null || expected === null ? null : Number(counted) - Number(expected);

export const sessionWire = (session: FakeTillSession) => {
  const difference = differenceOf(session);
  return {
    id: session.id,
    till_id: session.tillId,
    teller_user_id: session.tellerId,
    business_date: wireOf(session.businessDate),
    status: session.status,
    opening_balance: money(session.openingBalance),
    opened_at: session.openedAt,
    expected_closing: session.expected && money(session.expected),
    counted_closing: session.counted && money(session.counted),
    denominations: session.denominations,
    variance: difference === null ? null : money(String(difference)),
    variance_status: session.varianceStatus,
    variance_reason: session.varianceReason,
    variance_decided_by: session.varianceDecidedBy,
    variance_decided_at: session.varianceDecidedAt,
    variance_self_approved: session.varianceSelfApproved,
    variance_journal_entry_id: session.varianceJournalId,
    reopened_by: session.reopenedBy,
    reopened_at: session.reopenedAt,
    reopen_reason: session.reopenReason,
    closed_at: session.closedAt,
    row_version: session.rowVersion,
  };
};

export const tillsOf = ({ state, organisation }: AccessContext) =>
  (state.tills ??= []).filter((till) => till.organisationId === organisation.id);
export const sessionsOf = ({ state }: AccessContext, tillId: string) =>
  (state.tillSessions ??= [])
    .filter((session) => session.tillId === tillId)
    .sort((a, b) => b.openedAt.localeCompare(a.openedAt));

/** `unseen`: an id the caller can't see is a 404 only for a tenant-wide holder. */
export const unseen = (visibility: BranchVisibility) =>
  visibility === 'all'
    ? problem(404, 'resource_not_found', 'Resource not found.')
    : problem(403, 'forbidden', 'You are not permitted to perform this action.');

export function pathId({ params }: RouteContext, name: string): string {
  const id = params[name] ?? '';
  if (!UUID_PATTERN.test(id)) throw problem(400, 'invalid_parameter', `Invalid ${name}.`);
  return id;
}

export function findTill(
  access: AccessContext,
  id: string,
  visibility: BranchVisibility,
): FakeTill {
  const till = tillsOf(access).find((candidate) => candidate.id === id);
  if (!till || !canSee(visibility, till.branchId)) throw unseen(visibility);
  return till;
}

export function reader(context: RouteContext): {
  access: AccessContext;
  visibility: BranchVisibility;
} {
  const access = requireContext(context);
  requireTenantContext(access);
  const visibility = branchVisibility(access, VIEW);
  if (visibility !== 'all' && visibility.size === 0) {
    throw problem(403, 'forbidden', `Missing permission: ${VIEW}.`);
  }
  return { access, visibility };
}

export function writer(context: RouteContext, permission: string): AccessContext {
  const access = requireContext(context);
  requireAuthority(access, [permission]);
  requireTenantContext(access);
  return access;
}

export function audit(
  access: AccessContext,
  entityType: string,
  entityId: string,
  action: string,
): void {
  recordAuditEvent(access.state, access, {
    entityType,
    entityId,
    action,
    reason: null,
    severity: 'HIGH',
  });
}

function settingsOf(body: Record<string, unknown>) {
  const cashLimit = stringField(body, 'cash_limit', { required: false });
  if (cashLimit !== null && !AMOUNT.test(cashLimit)) throw notValid();
  return { name: stringField(body, 'name', { required: true }) ?? '', cashLimit };
}

function requireSettings(kind: FakeTill['kind'], name: string, cashLimit: string | null): void {
  if (name.trim() === '' || Array.from(name).length > 200) {
    throw refuse(422, 'name_invalid', 'A name is 1 to 200 characters.');
  }
  const fits =
    cashLimit === null
      ? kind === 'VAULT'
      : Number(cashLimit) > 0 && (cashLimit.split('.')[1] ?? '').replace(/0+$/, '').length <= 2;
  if (!fits) {
    throw refuse(422, 'till_invalid', 'A limit is positive; only a vault may have none.');
  }
}

async function create(context: RouteContext): Promise<void> {
  const body = objectBody(await readBody(context.req), [
    ...['branch_id', 'code', 'name', 'kind', 'cash_limit'],
  ]);
  const { name, cashLimit } = settingsOf(body);
  const code = stringField(body, 'code', { required: true }) ?? '';
  const branchId = stringField(body, 'branch_id', { required: true }) ?? '';
  const { kind } = body;
  if ((kind !== 'TILL' && kind !== 'VAULT') || !UUID_PATTERN.test(branchId)) {
    throw problem(400, 'invalid_json', 'Malformed request body.');
  }
  const access = writer(context, MANAGE);
  sendIdempotent(
    context,
    body,
    () => {
      const visibility = mutationVisibility(access, MANAGE);
      if (!canSee(visibility, branchId)) throw unseen(visibility);
      if (!/^[A-Z][A-Z0-9_-]{0,19}$/.test(code)) {
        throw refuse(422, 'till_invalid', "A till's code is 1 to 20 of A-Z, 0-9, _ and -.");
      }
      requireSettings(kind, name, cashLimit);
      const branch = access.state.branches.find(
        (row) => row.id === branchId && row.organisationId === access.organisation.id,
      );
      if (branch?.status !== 'ACTIVE') {
        throw refuse(422, 'till_branch_not_active', 'The branch is not an active branch.');
      }
      const others = tillsOf(access);
      if (others.some((other) => other.code === code)) {
        throw refuse(409, 'till_code_taken', 'A till of this code exists.');
      }
      if (
        kind === 'VAULT' &&
        others.some(
          (other) =>
            other.kind === 'VAULT' && other.status === 'ACTIVE' && other.branchId === branchId,
        )
      ) {
        throw refuse(409, 'vault_exists', 'The branch already has an active vault.');
      }
      const till: FakeTill = {
        id: randomUUID(),
        organisationId: access.organisation.id,
        branchId,
        code,
        name,
        kind,
        status: 'ACTIVE',
        cashLimit,
        cashBalance: '0',
        rowVersion: 0,
      };
      (access.state.tills ??= []).push(till);
      audit(access, 'TILL', till.id, 'till.create');
      return tillWire(till);
    },
    201,
  );
}

function activeTill(access: AccessContext, id: string): FakeTill {
  const till = findTill(access, id, mutationVisibility(access, MANAGE));
  if (till.status !== 'ACTIVE') throw refuse(409, 'till_closed', 'The till is closed.');
  return till;
}

async function update(context: RouteContext): Promise<void> {
  const id = pathId(context, 'till_id');
  const body = objectBody(await readBody(context.req), ['row_version', 'name', 'cash_limit']);
  const settings = settingsOf(body);
  if (typeof body.row_version !== 'number') throw notValid();
  const access = writer(context, MANAGE);
  sendIdempotent(context, body, () => {
    const till = activeTill(access, id);
    if (till.rowVersion !== body.row_version) {
      throw refuse(409, 'till_stale', 'The till changed since it was read.');
    }
    requireSettings(till.kind, settings.name, settings.cashLimit);
    Object.assign(till, settings, { rowVersion: till.rowVersion + 1 });
    audit(access, 'TILL', till.id, 'till.update');
    return tillWire(till);
  });
}

async function close(context: RouteContext): Promise<void> {
  const id = pathId(context, 'till_id');
  const body = objectBody(await readBody(context.req), []);
  const access = writer(context, MANAGE);
  sendIdempotent(context, body, () => {
    const till = activeTill(access, id);
    if (sessionsOf(access, id).some(({ status }) => status !== 'CLOSED')) {
      throw refuse(409, 'till_in_session', 'The till has a session that is not closed.');
    }
    if (Number(till.cashBalance) !== 0) {
      throw refuse(409, 'till_not_empty', 'The till still holds cash.');
    }
    Object.assign(till, { status: 'CLOSED', rowVersion: till.rowVersion + 1 });
    audit(access, 'TILL', till.id, 'till.close');
    return tillWire(till);
  });
}

/** Changes a till's cash and keeps the movement on the day, as `TillCash` does. */
export function moveCash(
  { state }: AccessContext,
  till: FakeTill,
  session: FakeTillSession,
  amount: number,
  type: FakeTillMovement['type'],
  origin: FakeTillMovement['origin'],
): void {
  Object.assign(till, {
    cashBalance: (Number(till.cashBalance) + amount).toFixed(2),
    rowVersion: till.rowVersion + 1,
  });
  (state.tillMovements ??= []).push({
    ...{ id: randomUUID(), sessionId: session.id, type, amount: amount.toFixed(2), origin },
    at: new Date().toISOString(),
  });
}

function supervised(access: AccessContext, sessionId: string) {
  const visibility = mutationVisibility(access, SUPERVISE);
  const session = access.state.tillSessions?.find(({ id }) => id === sessionId);
  if (!session) throw unseen(visibility);
  return { session, till: findTill(access, session.tillId, visibility) };
}

export function openDay(access: AccessContext): string {
  const { state, organisation } = access;
  const day = state.businessDates.find(({ organisationId }) => organisationId === organisation.id);
  const date = businessDateOf(state, organisation.id);
  if (day?.status !== 'OPEN' || date === null) {
    throw refuse(409, 'business_day_not_open', 'The business day is not open.');
  }
  return date;
}

async function approveVariance(context: RouteContext): Promise<void> {
  const id = pathId(context, 'till_session_id');
  const body = objectBody(await readBody(context.req), []);
  const access = writer(context, SUPERVISE);
  sendIdempotent(context, body, () => {
    const { session, till } = supervised(access, id);
    if (session.varianceStatus !== 'PENDING') {
      throw refuse(409, 'till_variance_not_pending', 'No difference waits here.');
    }
    const own = session.tellerId === access.claims.userId;
    if (
      own &&
      makerCheckerRequired(
        access.state,
        access.organisation.id,
        'require_maker_checker_for_till_variances',
      )
    ) {
      throw refuse(403, 'till_variance_self_decision', 'Another person approves it.');
    }
    if (Number(till.cashBalance) !== Number(session.expected)) {
      throw refuse(409, 'cash_count_outdated', 'Cash moved since the till was counted.');
    }
    openDay(access);
    if (access.claims.branchId !== till.branchId) {
      throw problem(403, 'accounting.context_mismatch', 'The branch is not the active one.');
    }
    const difference = Number(session.counted) - Number(session.expected);
    moveCash(access, till, session, difference, difference > 0 ? 'OVER' : 'SHORT', null);
    Object.assign(session, {
      varianceStatus: 'APPROVED',
      varianceDecidedBy: access.claims.userId,
      varianceDecidedAt: new Date().toISOString(),
      varianceSelfApproved: own,
      varianceJournalId: randomUUID(),
      rowVersion: session.rowVersion + 1,
    });
    audit(access, 'TILL_SESSION', session.id, 'till_session.variance_approve');
    return sessionWire(session);
  });
}

async function reopen(context: RouteContext): Promise<void> {
  const id = pathId(context, 'till_session_id');
  const body = objectBody(await readBody(context.req), ['reason']);
  const reason = stringField(body, 'reason', { required: false });
  const access = writer(context, SUPERVISE);
  sendIdempotent(context, body, () => {
    const { session, till } = supervised(access, id);
    if (reason === null || reason.trim() === '') {
      throw refuse(422, 'reason_required', 'A reason is required.');
    }
    if (session.tellerId === access.claims.userId) {
      throw refuse(403, 'till_session_self_reopen', 'Another person reopens your session.');
    }
    const notOpen = () => refuse(409, 'till_session_not_open', 'The session is not in that state.');
    if (session.status !== 'CLOSED') throw notOpen();
    if (till.status !== 'ACTIVE') throw refuse(409, 'till_closed', 'The till is closed.');
    if (session.businessDate !== openDay(access)) throw notOpen();
    if (sessionsOf(access, till.id).some(({ status }) => status !== 'CLOSED')) {
      throw refuse(409, 'till_in_session', 'The till has a session that is not closed.');
    }
    Object.assign(session, {
      status: 'OPEN',
      expected: null,
      counted: null,
      denominations: null,
      varianceStatus: null,
      varianceReason: null,
      varianceDecidedBy: null,
      varianceDecidedAt: null,
      varianceSelfApproved: false,
      varianceJournalId: null,
      reopenedBy: access.claims.userId,
      reopenedAt: new Date().toISOString(),
      reopenReason: reason,
      closedAt: null,
      rowVersion: session.rowVersion + 1,
    });
    audit(access, 'TILL_SESSION', session.id, 'till_session.reopen');
    return sessionWire(session);
  });
}

export const tillRoutes: Route[] = [
  route('GET', TILLS, (context) => {
    const { query, res } = context;
    const status = query.get('status');
    const branchId = query.get('branch_id');
    if (status !== null && !['ACTIVE', 'CLOSED'].includes(status)) {
      throw problem(400, 'invalid_parameter', 'Invalid status.');
    }
    if (branchId !== null && !UUID_PATTERN.test(branchId)) {
      throw problem(400, 'invalid_parameter', 'Invalid branch_id.');
    }
    const { access, visibility } = reader(context);
    if (branchId !== null && !canSee(visibility, branchId)) throw unseen(visibility);
    const rows = tillsOf(access)
      .filter((till) => canSee(visibility, till.branchId))
      .filter((till) => status === null || till.status === status)
      .filter((till) => branchId === null || till.branchId === branchId)
      .sort((a, b) => a.code.localeCompare(b.code));
    sendJson(res, 200, pageOf(rows.map(tillWire), query));
  }),
  route('POST', TILLS, create),
  route('GET', `${TILLS}/:till_id`, (context) => {
    const id = pathId(context, 'till_id');
    const { access, visibility } = reader(context);
    sendJson(context.res, 200, tillWire(findTill(access, id, visibility)));
  }),
  route('PUT', `${TILLS}/:till_id`, update),
  route('POST', `${TILLS}/:till_id/close`, close),
  route('GET', `${TILLS}/:till_id/sessions`, (context) => {
    const id = pathId(context, 'till_id');
    const { access, visibility } = reader(context);
    findTill(access, id, visibility);
    sendJson(context.res, 200, pageOf(sessionsOf(access, id).map(sessionWire), context.query));
  }),
  route('POST', `${SESSIONS}/:till_session_id/variance/approve`, approveVariance),
  route('POST', `${SESSIONS}/:till_session_id/reopen`, reopen),
];
