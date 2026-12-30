import { randomUUID } from 'node:crypto';
import { requireContext, requirePermission, requireTenantContext } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { recordAuditEvent } from '../audit-log.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { isoOfWire } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeBusinessDate, FakeCarried, FakeDayOverride } from '../state.mts';
import { makerCheckerRequired } from './settings.mts';

/**
 * What the end of a day depends on (platform #582, V124, `EndOfDayGate`, `BusinessDateController`'s
 * overrides and `DayEndCarryForwardController`). A day ends when no blocking check fails, or under a
 * request that a second person approved and that covers all that fails. Mirrors the platform's status
 * codes and check order.
 */

const OVERRIDES = '/api/v1/tenant/business-date/overrides';
const CARRIED = '/api/v1/day-end-carry-forwards';
const SWITCH = 'require_maker_checker_for_end_of_day_overrides';
const SUBJECTS = [
  'settlement_account_id',
  'suspense_item_id',
  'reconciliation_exception_id',
] as const;

interface Check {
  code: string;
  severity: 'BLOCKING' | 'ADVISORY';
  status: 'PASS' | 'FAIL' | 'WARN';
  detail: string;
  count?: number;
}

/** The platform's checks in its order (`CobReadiness`, then `PaymentsDayEndChecks`), `detail` included
 * though the UI never shows it, and `count` only on what is counted (omitted otherwise). */
export function readinessChecks(access: AccessContext, record: FakeBusinessDate): Check[] {
  const input = record.readiness;
  const open = record.status === 'OPEN';
  const pending = input?.pendingJournals ?? 0;
  const drafts = input?.draftJournals ?? 0;
  const breaks = input?.reconciliationBreaks ?? 0;
  const tolerance = input?.toleranceMatches ?? 0;
  return [
    {
      code: 'business_date_open',
      severity: 'BLOCKING',
      status: open ? 'PASS' : 'FAIL',
      detail: `The business date is ${record.status}.`,
    },
    {
      code: 'organisation_active',
      severity: 'BLOCKING',
      status: 'PASS',
      detail: 'The organisation is ACTIVE.',
    },
    {
      code: 'manual_journals_pending_approval',
      severity: 'BLOCKING',
      status: pending > 0 ? 'FAIL' : 'PASS',
      detail: `${pending} manual journal(s) await approval.`,
      count: pending,
    },
    {
      code: 'manual_journals_draft',
      severity: 'ADVISORY',
      status: drafts > 0 ? 'WARN' : 'PASS',
      detail: `${drafts} draft manual journal(s).`,
      count: drafts,
    },
    {
      code: 'reconciliation_breaks',
      severity: 'ADVISORY',
      status: breaks > 0 ? 'WARN' : 'PASS',
      detail: `${breaks} control account(s) with a break.`,
      count: breaks,
    },
    {
      code: 'reconciliation_tolerance_matches',
      severity: 'ADVISORY',
      status: tolerance > 0 ? 'WARN' : 'PASS',
      detail: `${tolerance} reconciliation(s) passed on a tolerance.`,
      count: tolerance,
    },
    {
      code: 'next_business_date_period_open',
      severity: 'BLOCKING',
      status: input?.nextPeriodBlocked ? 'FAIL' : 'PASS',
      detail: input?.nextPeriodBlocked
        ? 'No fiscal period covers the next business date.'
        : "Accounting is not in use; the next business date's period is not checked.",
    },
    {
      code: 'retained_earnings_account_designated',
      severity: 'ADVISORY',
      status: 'PASS',
      detail: 'No fiscal year is due to close; no retained-earnings account is needed yet.',
    },
    ...paymentChecks(access, record),
  ];
}

const carriedOf = ({ state, organisation }: AccessContext) =>
  (state.carried ??= []).filter(({ organisationId }) => organisationId === organisation.id);

/** What stops `day` and has no reason yet, by what a reason would name. */
function stopping(access: AccessContext, day: string): Record<FakeCarried['subject'], string[]> {
  const { state, organisation } = access;
  const today = isoOfWire(day) ?? day;
  const unexplained = (subject: FakeCarried['subject']) => (id: string) =>
    !carriedOf(access).some(
      (one) => one.date === day && one.subject === subject && one.subjectId === id,
    );
  const late = (settleBy: string | null) => settleBy !== null && settleBy < today;
  const covers = (accountId: string) =>
    (state.statements ?? []).some(
      (one) =>
        one.accountId === accountId &&
        (one.status === 'PARSED' || one.status === 'MATCHED') &&
        one.from <= today &&
        today <= one.to,
    );
  return {
    settlement_account_id: (state.settlementAccounts ?? [])
      .filter(
        (one) =>
          one.organisationId === organisation.id &&
          one.status === 'APPROVED' &&
          one.statementExpected &&
          !covers(one.id),
      )
      .map(({ id }) => id)
      .filter(unexplained('settlement_account_id')),
    suspense_item_id: (state.suspenseItems ?? [])
      .filter(({ status, settleBy }) => status === 'OPEN' && late(settleBy))
      .map(({ id }) => id)
      .filter(unexplained('suspense_item_id')),
    reconciliation_exception_id: (state.differences ?? [])
      .filter(
        ({ organisationId, open, settleBy }) =>
          organisationId === organisation.id && open && late(settleBy),
      )
      .map(({ id }) => id)
      .filter(unexplained('reconciliation_exception_id')),
  };
}

function paymentChecks(access: AccessContext, record: FakeBusinessDate): Check[] {
  const stops = stopping(access, record.date);
  const counted: Record<string, number> = {
    statements_imported: stops.settlement_account_id.length,
    suspense_resolved: stops.suspense_item_id.length,
    reconciliation_resolved: stops.reconciliation_exception_id.length,
    ...record.readiness?.payments,
  };
  const check = (code: string, severity: Check['severity'] = 'BLOCKING'): Check => {
    const count = counted[code] ?? 0;
    const failed = severity === 'BLOCKING' ? 'FAIL' : 'WARN';
    return {
      ...{ code, severity, count },
      ...{ status: count > 0 ? failed : 'PASS', detail: `${String(count)} open.` },
    };
  };
  return [
    ...[
      ...['tills_closed', 'vaults_closed', 'till_variances_decided', 'till_cash_returned'],
      ...['cash_transfers_decided', 'payout_batches_decided', 'checkoff_credited'],
      ...['statements_imported', 'suspense_resolved', 'reconciliation_resolved'],
      'receipts_cleared',
    ].map((code) => check(code)),
    check('floats_within_limits', 'ADVISORY'),
  ];
}

export const failingOf = (checks: readonly Check[]): string[] =>
  checks
    .filter(({ severity, status }) => severity === 'BLOCKING' && status === 'FAIL')
    .map(({ code }) => code);

const overridesOf = ({ state, organisation }: AccessContext) =>
  (state.dayOverrides ??= []).filter(({ organisationId }) => organisationId === organisation.id);
const authorised = (access: AccessContext, date: string, failing: readonly string[]) =>
  overridesOf(access).filter(
    (one) =>
      one.date === date &&
      (one.status === 'APPROVED' || one.status === 'USED') &&
      failing.every((code) => one.failedChecks.includes(code)),
  );
const refuse = (status: number, code: string, detail: string) =>
  problem(status, `lifecycle.end_of_day_${code}`, detail);
const secondPerson = ({ state, organisation }: AccessContext) =>
  makerCheckerRequired(state, organisation.id, SWITCH);

/** `EndOfDayGate.requireMayEnd`: refuses, or marks the request the day ends under. */
export function requireMayEnd(access: AccessContext, record: FakeBusinessDate): void {
  const failing = failingOf(readinessChecks(access, record));
  if (failing.length === 0) return;
  const covering = authorised(access, record.date, failing);
  if (covering.length === 0) {
    throw refuse(409, 'blocked', `The day may not end yet. These checks fail: ${failing.join()}.`);
  }
  const usable = covering.find(
    ({ decidedBy }) => !secondPerson(access) || decidedBy !== access.claims.userId,
  );
  if (!usable) {
    throw refuse(403, 'operator_authorised', 'Whoever authorised it may not end the day under it.');
  }
  usable.status = 'USED';
  usable.usedAt ??= new Date().toISOString();
}

function caller(context: RouteContext, ...permissions: string[]): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  for (const permission of permissions) requirePermission(access, permission);
  return access;
}

function dayOf({ state, organisation }: AccessContext): FakeBusinessDate {
  const day = state.businessDates.find(({ organisationId }) => organisationId === organisation.id);
  if (!day) throw problem(404, 'resource_not_found', 'Business date not found.');
  return day;
}

function overrideAt(context: RouteContext, access: AccessContext): FakeDayOverride {
  const one = overridesOf(access).find(({ id }) => id === context.params.override_id);
  if (!one) throw problem(404, 'resource_not_found', 'Resource not found.');
  return one;
}

const overrideWire = (one: FakeDayOverride, reads: boolean) => ({
  id: one.id,
  business_date: one.date,
  failed_checks: one.failedChecks,
  status: one.status,
  request_reason: reads ? one.reason : null,
  proposed_by: one.proposedBy,
  proposed_at: one.proposedAt,
  decided_by: one.decidedBy,
  decided_at: one.decidedAt,
  decision_reason: reads ? one.decisionReason : null,
  self_approved:
    (one.status === 'APPROVED' || one.status === 'USED') && one.decidedBy === one.proposedBy,
  used_at: one.usedAt,
});

const reasonOf = (body: Record<string, unknown>): string => {
  const reason = (stringField(body, 'reason', { required: true }) ?? '').trim();
  if (reason === '' || reason.length > 500) {
    throw problem(400, 'validation_failed', 'Validation failed.');
  }
  return reason;
};

const audit = (access: AccessContext, entityType: string, id: string, action: string) => {
  recordAuditEvent(access.state, access, {
    ...{ entityType, entityId: id, action, reason: null, severity: 'HIGH' },
  });
};

function decision(
  act: 'approve' | 'reject' | 'withdraw',
  permission: string,
  status: FakeDayOverride['status'],
): Route {
  return route('POST', `${OVERRIDES}/:override_id/${act}`, async (context) => {
    const access = caller(context, 'business_date.view', permission);
    const body = objectBody(await readBody(context.req), act === 'reject' ? ['reason'] : []);
    const reason = act === 'reject' ? reasonOf(body) : null;
    sendIdempotent(context, body, () => {
      const one = overrideAt(context, access);
      if (one.status !== 'PENDING') {
        throw refuse(409, 'override_not_pending', 'The override is not pending.');
      }
      const day = dayOf(access);
      if (act === 'approve' && (day.status !== 'OPEN' || day.date !== one.date)) {
        throw refuse(409, 'override_stale', 'It is no longer the open business date.');
      }
      const own = one.proposedBy === access.claims.userId;
      if (act === 'withdraw' && !own) {
        throw refuse(403, 'override_not_requester', 'Only the person who asked may withdraw it.');
      }
      if (own && (act === 'reject' || (act === 'approve' && secondPerson(access)))) {
        throw refuse(403, 'override_self_decision', 'The person who asked may not decide it.');
      }
      Object.assign(one, { status, decidedBy: access.claims.userId, decisionReason: reason });
      one.decidedAt = new Date().toISOString();
      audit(access, 'BUSINESS_DATE_OVERRIDE', one.id, `business_date.override_${act}`);
      return overrideWire(one, false);
    });
  });
}

const carriedWire = (one: FakeCarried, reads: boolean) => ({
  id: one.id,
  business_date: one.date,
  settlement_account_id: null,
  suspense_item_id: null,
  reconciliation_exception_id: null,
  [one.subject]: one.subjectId,
  reason: reads ? one.reason : null,
  created_by: one.createdBy,
  created_at: one.createdAt,
});

export const dayEndRoutes: Route[] = [
  route('GET', OVERRIDES, (context) => {
    const access = caller(context, 'business_date.view');
    const status = context.query.get('status');
    const rows = overridesOf(access)
      .filter((one) => status === null || one.status === status)
      .sort((a, b) => (isoOfWire(b.date) ?? '').localeCompare(isoOfWire(a.date) ?? ''));
    sendJson(
      context.res,
      200,
      pageOf(
        rows.map((one) => overrideWire(one, true)),
        context.query,
      ),
    );
  }),
  route('GET', `${OVERRIDES}/:override_id`, (context) => {
    const access = caller(context, 'business_date.view');
    sendJson(context.res, 200, overrideWire(overrideAt(context, access), true));
  }),
  route('POST', OVERRIDES, async (context) => {
    const access = caller(context, 'business_date.view', 'cob.start');
    const body = objectBody(await readBody(context.req), ['reason', 'new_business_date']);
    const reason = reasonOf(body);
    sendIdempotent(context, body, () => {
      const day = dayOf(access);
      if (day.status !== 'OPEN') {
        throw refuse(409, 'override_stale', 'The business date is not open.');
      }
      const failing = failingOf(readinessChecks(access, day));
      if (failing.length === 0) {
        throw refuse(409, 'nothing_to_override', 'No check fails, so the day may end.');
      }
      const waits = overridesOf(access).some(
        ({ date, status }) => date === day.date && status === 'PENDING',
      );
      if (waits || authorised(access, day.date, failing).length > 0) {
        throw refuse(409, 'override_open', 'An override of this day already waits.');
      }
      const one: FakeDayOverride = {
        ...{ id: randomUUID(), organisationId: access.organisation.id, date: day.date },
        ...{ failedChecks: failing, status: 'PENDING', reason, usedAt: null },
        ...{ proposedBy: access.claims.userId, proposedAt: new Date().toISOString() },
        ...{ decidedBy: null, decidedAt: null, decisionReason: null },
      };
      access.state.dayOverrides?.unshift(one);
      audit(access, 'BUSINESS_DATE_OVERRIDE', one.id, 'business_date.override_request');
      return overrideWire(one, false);
    });
  }),
  decision('approve', 'business_date.override', 'APPROVED'),
  decision('reject', 'business_date.override', 'REJECTED'),
  decision('withdraw', 'cob.start', 'WITHDRAWN'),

  route('GET', CARRIED, (context) => {
    const access = caller(context, 'statement.view');
    const date = context.query.get('business_date');
    const rows = carriedOf(access).filter((one) => date === null || one.date === date);
    sendJson(
      context.res,
      200,
      pageOf(
        rows.map((one) => carriedWire(one, true)),
        context.query,
      ),
    );
  }),
  route('POST', CARRIED, async (context) => {
    const access = caller(context, 'day_end.carry_forward', 'statement.view');
    const body = objectBody(await readBody(context.req), [...SUBJECTS, 'reason']);
    const reason = reasonOf(body);
    const [subject, ...others] = SUBJECTS.filter((name) => typeof body[name] === 'string');
    if (subject === undefined || others.length > 0) {
      throw problem(422, 'payments.carry_forward_subject_invalid', 'Name exactly one thing.');
    }
    const subjectId = String(body[subject]);
    if (!UUID.test(subjectId)) throw problem(400, 'validation_failed', 'Validation failed.');
    sendIdempotent(context, body, () => {
      const day = dayOf(access);
      if (day.status !== 'OPEN') {
        throw problem(409, 'payments.business_day_not_open', 'The business day is not open.');
      }
      if (!stopping(access, day.date)[subject].includes(subjectId)) {
        throw problem(
          409,
          'payments.carry_forward_not_needed',
          'It does not stop the day, or its reason was given already.',
        );
      }
      const one: FakeCarried = {
        ...{ id: randomUUID(), organisationId: access.organisation.id, date: day.date },
        ...{ subject, subjectId, reason, createdBy: access.claims.userId },
        createdAt: new Date().toISOString(),
      };
      access.state.carried?.unshift(one);
      audit(access, 'DAY_END_CARRY_FORWARD', one.id, 'day_end.carry_forward');
      return carriedWire(one, false);
    });
  }),
];
