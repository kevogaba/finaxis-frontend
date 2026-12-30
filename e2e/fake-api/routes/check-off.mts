import { randomUUID } from 'node:crypto';
import { requireContext, requirePermission, requireTenantContext } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeCheckoffCycle, FakeCheckoffLine } from '../state.mts';
import { sendFile } from './members.mts';
import { audit, notValid, openDay, pathId, refuse, writer } from './tills.mts';

/**
 * An employer's month and the list of what its staff should pay (platform #575, V118,
 * `CheckoffCycleController`), checked tenant-wide. Mirrors the platform's status codes and check
 * order.
 *
 * The job that makes a list runs after the answer there; here it is made once the month was read
 * while it is BUILDING. Not modelled: a layout's characters, and what an obligation asks for beyond
 * what is due.
 */

const ALL = '/api/v1/checkoff-cycles';
const ONE = `${ALL}/:checkoff_cycle_id`;
const VIEW = 'checkoff.view';
const PREPARE = 'checkoff.prepare';
const STATUSES = ['OPEN', 'BUILDING', 'SCHEDULED', 'REMITTED', 'RECONCILED', 'CLOSED'];

const wire = (cycle: FakeCheckoffCycle) => ({
  id: cycle.id,
  employer_id: cycle.employerId,
  period: dateOf(cycle.period),
  currency_code: 'KES',
  status: cycle.status,
  schedule_profile_id: cycle.layoutId,
  schedule_as_of: cycle.asOf === null ? null : dateOf(cycle.asOf),
  failure_code: cycle.failure,
  schedule: cycle.schedule && {
    digest: 'a'.repeat(64),
    line_count: cycle.schedule.lineCount,
    excluded_count: cycle.schedule.excludedCount,
    expected_amount: cycle.schedule.amount,
    scheduled_at: cycle.schedule.madeAt,
  },
  opened_by: cycle.openedBy,
  opened_at: cycle.openedAt,
  closed_at: cycle.closedAt,
  row_version: cycle.rowVersion,
});

const lineWire = (line: FakeCheckoffLine) => ({
  member_id: line.memberId,
  obligation_type: line.type,
  obligation_reference: line.reference,
  expected_amount: line.amount,
  overdue_amount: line.overdue,
  excluded_reason: line.exclusion,
});

/** `yyyy-mm-dd` as the wire's `dd-MM-yyyy`, and back. */
const dateOf = (date: string) => date.split('-').reverse().join('-');
const monthOf = (date: string) => `${date.slice(0, 7)}-01`;
function lastDayOf(period: string): string {
  const day = new Date(`${period}T00:00:00Z`);
  day.setUTCMonth(day.getUTCMonth() + 1, 0);
  return day.toISOString().slice(0, 10);
}

export const cyclesOf = ({ state, organisation }: AccessContext) =>
  (state.checkoffCycles ??= []).filter(({ organisationId }) => organisationId === organisation.id);
export const scheduleOf = ({ state }: AccessContext, cycleId: string) =>
  (state.checkoffLines ??= []).filter((line) => line.cycleId === cycleId);

function reader(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  requirePermission(access, VIEW);
  return access;
}

function found(context: RouteContext, access: AccessContext): FakeCheckoffCycle {
  const id = pathId(context, 'checkoff_cycle_id');
  const cycle = cyclesOf(access).find((one) => one.id === id);
  if (!cycle) throw problem(404, 'resource_not_found', 'Not found.');
  return cycle;
}

/** What the platform's job does: one line for each thing a member of the staff pays. */
function build(access: AccessContext, cycle: FakeCheckoffCycle): void {
  const lines: FakeCheckoffLine[] = [];
  const left = (memberId: string, exclusion: FakeCheckoffLine['exclusion']) =>
    lines.push({
      ...{ cycleId: cycle.id, memberId, type: null, reference: null, payrollNumber: null },
      ...{ amount: '0', overdue: '0', exclusion },
    });
  for (const member of access.state.members ?? []) {
    const work = member.employments?.find(({ employerId }) => employerId === cycle.employerId);
    if (!work) continue;
    if (work.toDate !== undefined) left(member.id, 'LEFT_EMPLOYER');
    else if (member.status !== 'ACTIVE') left(member.id, 'NOT_ACTIVE');
    else {
      const owed = (access.state.obligations ?? []).filter(
        ({ memberId, due }) => memberId === member.id && Number(due) > 0,
      );
      if (owed.length > 0 && work.payrollNumber === undefined) left(member.id, 'NO_PAYROLL_NUMBER');
      else {
        for (const { type, reference, due } of owed) {
          lines.push({
            ...{ cycleId: cycle.id, memberId: member.id, type, reference, exclusion: null },
            ...{ amount: due, overdue: due, payrollNumber: work.payrollNumber ?? null },
          });
        }
      }
    }
  }
  const asked = lines.filter(({ exclusion }) => exclusion === null);
  const kept = asked.length === 0 ? lines.filter(({ exclusion }) => exclusion !== null) : lines;
  access.state.checkoffLines = [
    ...(access.state.checkoffLines ?? []).filter(({ cycleId }) => cycleId !== cycle.id),
    ...kept,
  ];
  cycle.rowVersion += 1;
  cycle.failure = asked.length === 0 ? 'NOTHING_EXPECTED' : null;
  cycle.status = asked.length === 0 ? 'OPEN' : 'SCHEDULED';
  cycle.schedule =
    asked.length === 0
      ? null
      : {
          lineCount: asked.length,
          excludedCount: lines.length - asked.length,
          amount: String(asked.reduce((sum, { amount }) => sum + Number(amount), 0)),
          madeAt: new Date().toISOString(),
        };
}

async function open(context: RouteContext): Promise<void> {
  const body = objectBody(await readBody(context.req), ['employer_id', 'period']);
  const access = writer(context, PREPARE);
  const { employer_id: employerId, period } = body;
  if (typeof employerId !== 'string') throw notValid();
  if (typeof period !== 'string' || !/^\d{2}-\d{2}-\d{4}$/.test(period)) throw notValid();
  sendIdempotent(
    context,
    body,
    () => {
      requirePermission(access, PREPARE);
      const employer = (access.state.employers ?? []).find(({ id }) => id === employerId);
      if (employer?.status !== 'ACTIVE') {
        throw refuse(422, 'checkoff_employer_inactive', 'No active employer has this id.');
      }
      const today = monthOf(openDay(access));
      const next = new Date(`${lastDayOf(today)}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      const month = dateOf(period);
      if (month !== today && month !== next.toISOString().slice(0, 10)) {
        throw refuse(422, 'checkoff_period_invalid', 'This month or the next one.');
      }
      const known = cyclesOf(access).some(
        (one) => one.employerId === employerId && one.period === month,
      );
      if (known) throw refuse(409, 'checkoff_cycle_exists', 'The month was opened already.');
      const cycle: FakeCheckoffCycle = {
        ...{ id: randomUUID(), organisationId: access.organisation.id, employerId, period: month },
        ...{ status: 'OPEN', layoutId: null, asOf: null, failure: null, schedule: null },
        ...{ openedBy: access.membership.userId, openedAt: new Date().toISOString() },
        ...{ closedAt: null, rowVersion: 0 },
      };
      (access.state.checkoffCycles ??= []).push(cycle);
      audit(access, 'checkoff_cycle', cycle.id, 'checkoff.open');
      return wire(cycle);
    },
    201,
  );
}

async function schedule(context: RouteContext): Promise<void> {
  const body = objectBody(await readBody(context.req), ['schedule_profile_id']);
  const access = writer(context, PREPARE);
  const layoutId = body.schedule_profile_id;
  if (typeof layoutId !== 'string') throw notValid();
  sendIdempotent(context, body, () => {
    requirePermission(access, PREPARE);
    const cycle = found(context, access);
    const today = openDay(access);
    const layout = (access.state.fileProfiles ?? []).find(({ id }) => id === layoutId);
    if (layout?.kind !== 'CHECKOFF_SCHEDULE' || layout.status !== 'ACTIVE') {
      throw refuse(422, 'file_profile_not_usable', 'No active layout of this kind has this id.');
    }
    if (cycle.status !== 'OPEN' && cycle.status !== 'SCHEDULED') {
      throw refuse(409, 'checkoff_wrong_status', 'The cycle is not OPEN or SCHEDULED.');
    }
    if (cycle.period < monthOf(today)) {
      throw refuse(409, 'checkoff_period_over', 'The month of the cycle is over.');
    }
    Object.assign(cycle, {
      ...{ status: 'BUILDING', layoutId, schedule: null, failure: null },
      ...{ asOf: cycle.period > today ? cycle.period : today, rowVersion: cycle.rowVersion + 1 },
    });
    audit(access, 'checkoff_cycle', cycle.id, 'checkoff.request_schedule');
    return wire(cycle);
  });
}

async function close(context: RouteContext): Promise<void> {
  const body = objectBody(await readBody(context.req), []);
  const access = writer(context, PREPARE);
  sendIdempotent(context, body, () => {
    requirePermission(access, PREPARE);
    const cycle = found(context, access);
    if (cycle.status === 'BUILDING' || cycle.status === 'CLOSED') {
      throw refuse(409, 'checkoff_wrong_status', `The cycle is ${cycle.status}.`);
    }
    if (openDay(access) < lastDayOf(cycle.period)) {
      throw refuse(409, 'checkoff_period_not_over', 'The month of the cycle is not over.');
    }
    cycle.status = 'CLOSED';
    cycle.closedAt = new Date().toISOString();
    cycle.rowVersion += 1;
    audit(access, 'checkoff_cycle', cycle.id, 'checkoff.close');
    return wire(cycle);
  });
}

function list(context: RouteContext): void {
  const access = reader(context);
  const status = context.query.get('status');
  if (status !== null && !STATUSES.includes(status)) {
    throw problem(400, 'invalid_parameter', 'Invalid status.');
  }
  const employerId = context.query.get('employer_id');
  const rows = cyclesOf(access)
    .filter((one) => (status ?? one.status) === one.status)
    .filter((one) => (employerId ?? one.employerId) === one.employerId)
    .sort((a, b) => b.period.localeCompare(a.period) || b.id.localeCompare(a.id));
  sendJson(context.res, 200, pageOf(rows.map(wire), context.query));
}

export const checkOffRoutes: Route[] = [
  route('POST', ALL, open),
  route('GET', ALL, list),
  route('GET', ONE, (context) => {
    const access = reader(context);
    const cycle = found(context, access);
    sendJson(context.res, 200, wire(cycle));
    if (cycle.status === 'BUILDING') build(access, cycle);
  }),
  route('GET', `${ONE}/lines`, (context) => {
    const access = reader(context);
    const excluded = context.query.get('excluded') === 'true';
    const rows = scheduleOf(access, found(context, access).id).filter(
      ({ exclusion }) => (exclusion !== null) === excluded,
    );
    sendJson(context.res, 200, pageOf(rows.map(lineWire), context.query));
  }),
  route('GET', `${ONE}/file`, (context) => {
    const access = reader(context);
    requirePermission(access, PREPARE);
    const cycle = found(context, access);
    if (cycle.schedule === null || cycle.status === 'CLOSED') {
      throw problem(404, 'resource_not_found', 'Not found.');
    }
    const people = new Map<string, number>();
    for (const { payrollNumber, amount } of scheduleOf(access, cycle.id)) {
      if (payrollNumber === null) continue;
      people.set(payrollNumber, (people.get(payrollNumber) ?? 0) + Number(amount));
    }
    const lines = [...people].map(([number, amount]) => `${number},${amount.toFixed(2)}`);
    const content = Buffer.from(['Payroll no,Amount', ...lines, ''].join('\r\n'));
    sendFile(context, {
      contentType: 'application/octet-stream',
      content: content.toString('base64'),
    });
  }),
  route('POST', `${ONE}/schedule`, schedule),
  route('POST', `${ONE}/close`, close),
];
