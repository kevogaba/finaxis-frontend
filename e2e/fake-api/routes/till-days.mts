import { randomUUID } from 'node:crypto';
import { canSee, mutationVisibility } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeTill, FakeTillMovement, FakeTillSession } from '../state.mts';
import { businessDateOf, wireOf } from './fiscal-calendar.mts';
import {
  audit,
  findTill,
  money,
  notValid,
  openDay,
  pathId,
  reader,
  refuse,
  SESSIONS,
  sessionWire,
  tillWire,
  unseen,
  writer,
} from './tills.mts';

/**
 * What the holder of a till does to their own day (platform #570, `TillSessionController`): opening,
 * counting, counting again and closing, their own till with the day's totals, and the movements of a
 * day. Mirrors the platform's status codes and check order.
 *
 * Not modelled: the teller approvals a close ends.
 */

const OPERATE = 'till_session.operate';

const notOpen = () => refuse(409, 'till_session_not_open', 'The session is not in that state.');

const movementWire = (session: FakeTillSession) => (movement: FakeTillMovement) => ({
  id: movement.id,
  till_id: session.tillId,
  session_id: session.id,
  type: movement.type,
  amount: money(movement.amount),
  business_date: wireOf(session.businessDate),
  source_reference: movement.origin
    ? `${movement.origin.type.toLowerCase().replace('_', '-')}:${movement.origin.id}`
    : 'opening',
  journal_entry_id: movement.id,
  origin: movement.origin && {
    ...{ type: movement.origin.type, id: movement.origin.id, number: movement.origin.number },
    member_id: movement.origin.memberId,
  },
  created_by: session.tellerId,
  created_at: movement.at,
});

const movementsOf = ({ state }: AccessContext, sessionId: string) =>
  (state.tillMovements ?? []).filter((movement) => movement.sessionId === sessionId);

const denominationsOf = ({ state, organisation }: AccessContext): string[] =>
  (
    state.tenantSettings.find(
      ({ organisationId, key }) =>
        organisationId === organisation.id && key === 'cash_denominations',
    )?.value ?? ''
  )
    .split(',')
    .filter((value) => value.trim() !== '')
    .sort((a, b) => Number(b) - Number(a));

/** The day still to close, whatever its date, or else the one of today. */
function currentDay(access: AccessContext, today: string | null): FakeTillSession | undefined {
  const own = (access.state.tillSessions ?? []).filter(
    ({ tellerId }) => tellerId === access.claims.userId,
  );
  return (
    own.find(({ status }) => status !== 'CLOSED') ??
    own.find(({ businessDate }) => businessDate === today)
  );
}

function mine(context: RouteContext): void {
  const { access, visibility } = reader(context);
  const today = businessDateOf(access.state, access.organisation.id);
  const session = currentDay(access, today);
  const till = access.state.tills?.find(({ id }) => id === session?.tillId);
  const held = session && till && canSee(visibility, till.branchId) ? { session, till } : null;
  const totals = new Map<string, { count: number; amount: number }>();
  for (const { type, amount } of held ? movementsOf(access, held.session.id) : []) {
    const { count, amount: sum } = totals.get(type) ?? { count: 0, amount: 0 };
    totals.set(type, { count: count + 1, amount: sum + Number(amount) });
  }
  sendJson(context.res, 200, {
    business_date: today && wireOf(today),
    denominations: denominationsOf(access),
    till: held && tillWire(held.till),
    session: held && sessionWire(held.session),
    totals: [...totals].map(([type, { count, amount }]) => ({
      ...{ type, count },
      amount: amount.toFixed(2),
    })),
  });
}

function dayOf(context: RouteContext): { access: AccessContext; session: FakeTillSession } {
  const id = pathId(context, 'till_session_id');
  const { access, visibility } = reader(context);
  const session = access.state.tillSessions?.find((candidate) => candidate.id === id);
  if (!session) throw unseen(visibility);
  findTill(access, session.tillId, visibility);
  return { access, session };
}

async function open(context: RouteContext): Promise<void> {
  const id = pathId(context, 'till_id');
  const body = objectBody(await readBody(context.req), []);
  const access = writer(context, OPERATE);
  sendIdempotent(
    context,
    body,
    () => {
      const till = findTill(access, id, mutationVisibility(access, OPERATE));
      if (till.status !== 'ACTIVE') throw refuse(409, 'till_closed', 'The till is closed.');
      const today = openDay(access);
      const days = (access.state.tillSessions ??= []);
      if (days.some(({ tillId, status }) => tillId === id && status !== 'CLOSED')) {
        throw refuse(409, 'till_in_session', 'The till has a session that is not closed.');
      }
      const { userId } = access.claims;
      if (days.some((day) => day.tellerId === userId && day.businessDate === today)) {
        throw refuse(409, 'teller_session_exists', 'You already had a session on this date.');
      }
      const session: FakeTillSession = {
        ...{ id: randomUUID(), tillId: id, tellerId: userId, businessDate: today },
        ...{ status: 'OPEN', openingBalance: till.cashBalance, openedAt: new Date().toISOString() },
        ...{ expected: null, counted: null, denominations: null },
        ...{ varianceStatus: null, varianceReason: null, varianceDecidedBy: null },
        ...{ varianceDecidedAt: null, varianceSelfApproved: false, varianceJournalId: null },
        ...{ reopenedBy: null, reopenedAt: null, reopenReason: null, closedAt: null },
        rowVersion: 0,
      };
      days.push(session);
      audit(access, 'TILL_SESSION', session.id, 'till_session.open');
      return sessionWire(session);
    },
    201,
  );
}

/** The caller's own day in `status`, with its till. */
function own(
  access: AccessContext,
  id: string,
  status: FakeTillSession['status'],
): { session: FakeTillSession; till: FakeTill } {
  const visibility = mutationVisibility(access, OPERATE);
  const session = access.state.tillSessions?.find((candidate) => candidate.id === id);
  if (!session) throw unseen(visibility);
  const till = findTill(access, session.tillId, visibility);
  if (session.tellerId !== access.claims.userId) {
    throw refuse(403, 'till_session_not_teller', 'Only the person who holds the till may do this.');
  }
  if (session.status !== status) throw notOpen();
  return { session, till };
}

function linesOf(value: unknown): { value: string; count: number }[] {
  if (!Array.isArray(value)) throw notValid();
  return value.map((line: unknown) => {
    const fields = objectBody(line, ['value', 'count']);
    const amount = stringField(fields, 'value', { required: true }) ?? '';
    if (typeof fields.count !== 'number') throw notValid();
    return { value: amount, count: fields.count };
  });
}

async function count(context: RouteContext): Promise<void> {
  const id = pathId(context, 'till_session_id');
  const body = objectBody(await readBody(context.req), ['denominations', 'variance_reason']);
  const lines = linesOf(body.denominations);
  const reason = stringField(body, 'variance_reason', { required: false });
  const access = writer(context, OPERATE);
  sendIdempotent(context, body, () => {
    const { session, till } = own(access, id, 'OPEN');
    const known = denominationsOf(access).map(Number);
    const values = lines.map(({ value }) => Number(value));
    if (
      new Set(values).size !== values.length ||
      lines.some((line) => !(Number(line.value) > 0) || !(line.count > 0)) ||
      (known.length > 0 && values.some((value) => !known.includes(value)))
    ) {
      throw refuse(422, 'cash_count_invalid', 'Each note is one the society counts, named once.');
    }
    const counted = lines.reduce((sum, line) => sum + Number(line.value) * line.count, 0);
    const differs = counted !== Number(till.cashBalance);
    if (differs && (reason === null || reason.trim() === '')) {
      throw refuse(422, 'reason_required', 'A reason is required.');
    }
    Object.assign(session, {
      ...{ status: 'BALANCING', expected: till.cashBalance, counted: counted.toFixed(2) },
      denominations: lines.map((line) => ({ value: money(line.value), count: line.count })),
      varianceStatus: differs ? 'PENDING' : null,
      varianceReason: differs ? reason : null,
      rowVersion: session.rowVersion + 1,
    });
    audit(access, 'TILL_SESSION', session.id, 'till_session.count');
    return sessionWire(session);
  });
}

async function resume(context: RouteContext): Promise<void> {
  const id = pathId(context, 'till_session_id');
  const body = objectBody(await readBody(context.req), []);
  const access = writer(context, OPERATE);
  sendIdempotent(context, body, () => {
    const { session } = own(access, id, 'BALANCING');
    if (session.businessDate !== openDay(access) || session.varianceStatus === 'APPROVED') {
      throw notOpen();
    }
    Object.assign(session, {
      ...{ status: 'OPEN', expected: null, counted: null, denominations: null },
      ...{ varianceStatus: null, varianceReason: null, rowVersion: session.rowVersion + 1 },
    });
    audit(access, 'TILL_SESSION', session.id, 'till_session.resume');
    return sessionWire(session);
  });
}

async function close(context: RouteContext): Promise<void> {
  const id = pathId(context, 'till_session_id');
  const body = objectBody(await readBody(context.req), []);
  const access = writer(context, OPERATE);
  sendIdempotent(context, body, () => {
    const { session, till } = own(access, id, 'BALANCING');
    if (session.varianceStatus === 'PENDING') {
      throw refuse(409, 'till_variance_pending', 'The difference waits for its approval.');
    }
    if (till.kind === 'TILL' && Number(till.cashBalance) !== 0) {
      throw refuse(409, 'till_not_empty', 'The till still holds cash for the vault.');
    }
    if (till.kind === 'VAULT' && Number(till.cashBalance) !== Number(session.counted)) {
      throw refuse(409, 'cash_count_outdated', 'The vault no longer holds what was counted.');
    }
    Object.assign(session, {
      ...{ status: 'CLOSED', closedAt: new Date().toISOString() },
      rowVersion: session.rowVersion + 1,
    });
    audit(access, 'TILL_SESSION', session.id, 'till_session.close');
    return sessionWire(session);
  });
}

export const tillDayRoutes: Route[] = [
  route('GET', `${SESSIONS}/mine`, mine),
  route('GET', `${SESSIONS}/:till_session_id`, (context) => {
    sendJson(context.res, 200, sessionWire(dayOf(context).session));
  }),
  route('GET', `${SESSIONS}/:till_session_id/movements`, (context) => {
    const newestFirst = context.query.get('newest_first') ?? 'false';
    if (!['true', 'false'].includes(newestFirst)) {
      throw problem(400, 'invalid_parameter', 'Invalid newest_first.');
    }
    const { access, session } = dayOf(context);
    const rows = movementsOf(access, session.id).map(movementWire(session));
    sendJson(
      context.res,
      200,
      pageOf(newestFirst === 'true' ? rows.reverse() : rows, context.query),
    );
  }),
  route('POST', '/api/v1/tills/:till_id/sessions', open),
  route('POST', `${SESSIONS}/:till_session_id/count`, count),
  route('POST', `${SESSIONS}/:till_session_id/resume`, resume),
  route('POST', `${SESSIONS}/:till_session_id/close`, close),
];
