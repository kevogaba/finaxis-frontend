import { randomUUID } from 'node:crypto';
import {
  branchVisibility,
  canSee,
  requireAuthority,
  requireContext,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody } from '../http.mts';
import { sendIdempotent, sendIdempotentWith } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeMember, FakeMemberExit, RunState } from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import { move, requireState } from './member-applications.mts';
import {
  bylawsInForce,
  invalidParameter,
  isoOfWire,
  isWireDate,
  mutableMember,
  readUpload,
  recordMemberEvent,
  required,
  versionOf,
  visibleMember,
} from './members.mts';
import { makerCheckerRequired } from './settings.mts';

/**
 * A member's exit (platform #548, `MemberExitController`), and the queue of every exit, in the
 * services' own order.
 */

const PATH = '/api/v1/members/:member_id/exits';
const EXIT = `${PATH}/:exit_id`;
const CHANGE = 'member_status.change';
const APPROVE = 'member_exit.approve';
const KINDS: readonly FakeMemberExit['kind'][] = ['VOLUNTARY', 'DECEASED', 'EXPELLED'];
const LEAVES_FROM: readonly FakeMember['status'][] = ['ACTIVE', 'DORMANT', 'SUSPENDED'];
/** The kind each file is evidence of. */
const EVIDENCE: Readonly<Record<string, FakeMemberExit['kind']>> = {
  SIGNED_FORM: 'VOLUNTARY',
  DEATH_RECORD: 'DECEASED',
};
const DAY_MS = 86_400_000;

const refuse = (status: number, code: string) => problem(status, `member.${code}`, 'Not accepted.');
const exitsOf = ({ state }: RouteContext) => (state.memberExits ??= []);
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

function today({ state }: RouteContext, access: AccessContext): string {
  const date = businessDateOf(state, access.organisation.id);
  if (date === null) throw refuse(409, 'business_date_missing');
  return date;
}

/** What the exit still needs before it can be completed (`missingExitEvidence`). */
function missingEvidence({ state }: RouteContext, exit: FakeMemberExit, organisationId: string) {
  const signed = state.tenantSettings.some(
    (setting) =>
      setting.organisationId === organisationId &&
      setting.key === 'member_exit_signed_request_required' &&
      setting.value === 'true',
  );
  if (exit.kind === 'DECEASED') return exit.deathRecordId ? [] : ['DEATH_RECORD'];
  if (exit.kind === 'EXPELLED') return exit.resolutionReference ? [] : ['RESOLUTION_REFERENCE'];
  return signed && !exit.signedFormId ? ['SIGNED_FORM'] : [];
}

function wireExit(context: RouteContext, access: AccessContext, exit: FakeMemberExit) {
  const open = exit.status === 'REQUESTED';
  const date = businessDateOf(context.state, access.organisation.id);
  const missing = open ? missingEvidence(context, exit, access.organisation.id) : [];
  const waits = [
    ...(context.state.statusRequests ?? []),
    ...(context.state.memberChanges ?? []),
  ].some(({ memberId, status }) => memberId === exit.memberId && status === 'PENDING');
  const held = [
    { product: 'deposits', reasons: exit.depositReasons ?? [] },
    { product: 'lending', reasons: exit.loanReasons ?? [] },
  ].filter(({ reasons }) => open && reasons.length > 0);
  return {
    id: exit.id,
    member_id: exit.memberId,
    kind: exit.kind,
    status: exit.status,
    notice_given_on: wireOf(exit.noticeGivenOn),
    effective_on: wireOf(exit.effectiveOn),
    days_remaining: open && date !== null ? Math.max(0, daysBetween(date, exit.effectiveOn)) : null,
    refund_due_on: exit.refundDueOn === undefined ? null : wireOf(exit.refundDueOn),
    previous_status: exit.previousStatus,
    death_record_document_id: exit.deathRecordId ?? null,
    signed_form_document_id: exit.signedFormId ?? null,
    resolution_reference: exit.resolutionReference ?? null,
    missing_evidence: missing,
    // Only what deposits and loans wait for is played: a scenario names the reasons.
    clearance: held,
    ready_to_complete:
      open &&
      date !== null &&
      date >= exit.effectiveOn &&
      missing.length === 0 &&
      held.length === 0 &&
      !exit.withdrawal &&
      !waits,
    nominees_to_call: nomineesToCall(context, access, exit),
    withdrawal: exit.withdrawal
      ? {
          requested_by: exit.withdrawal.requestedBy,
          requested_at: exit.withdrawal.requestedAt,
          reason: exit.withdrawal.reason,
        }
      : null,
    dropped_cancellations: [...(exit.dropped ?? [])]
      .reverse()
      .slice(0, 10)
      .map((dropped) => ({
        outcome: dropped.outcome,
        requested_by: dropped.requestedBy,
        requested_at: dropped.requestedAt,
        reason: dropped.reason,
        decided_by: dropped.decidedBy,
        decided_at: dropped.decidedAt,
        rejection_reason: dropped.rejectionReason,
      })),
    maker_ids: exit.status === 'REQUESTED' ? makersOf(context.state, exit) : [],
    requested_by: exit.requestedBy,
    requested_at: exit.requestedAt,
    decided_by: exit.decidedBy ?? null,
    decided_at: exit.decidedAt ?? null,
    row_version: exit.rowVersion,
  };
}
const wireOf = (iso: string) => iso.split('-').reverse().join('-');

/** `MemberExitReadiness.makers`: who recorded it, stated its resolution or added its evidence. */
function makersOf(state: RunState, exit: FakeMemberExit): string[] {
  const evidence = [exit.deathRecordId, exit.signedFormId];
  const member = state.members?.find(({ id }) => id === exit.memberId);
  const uploaded = (member?.documents ?? [])
    .filter(({ id }) => evidence.includes(id))
    .map(({ uploadedBy }) => uploadedBy);
  return [...new Set([exit.requestedBy, exit.resolutionBy, ...uploaded])]
    .filter((id) => id !== undefined)
    .toSorted();
}

/** The nominees of a completed death without a contact a message can reach. */
function nomineesToCall({ state }: RouteContext, access: AccessContext, exit: FakeMemberExit) {
  if (exit.kind !== 'DECEASED' || exit.status !== 'COMPLETED') return [];
  const member = state.members?.find(({ id }) => id === exit.memberId);
  const follows = member && canSee(branchVisibility(access, APPROVE), member.homeBranchId);
  return (member?.relatedParties ?? [])
    .filter(({ kind, contact }) => kind === 'NOMINEE' && !/^\+|@/.test(contact ?? ''))
    .map((nominee) => ({
      related_party_id: nominee.id,
      full_name: nominee.fullName,
      contact: follows ? (nominee.contact ?? null) : null,
    }));
}

/** `MemberExitQueueController`: the first to take effect first. */
function queue(context: RouteContext): void {
  const access = requireContext(context);
  const visibility = branchVisibility(access, 'member.view');
  if (visibility !== 'all' && visibility.size === 0)
    throw problem(403, 'forbidden', 'Missing permission.');
  const { query, state } = context;
  const one = <Value extends string>(name: string, known: readonly Value[]) => {
    const raw = query.get(name);
    if (raw === null || raw === '') return undefined;
    const value = known.find((candidate) => candidate === raw);
    if (!value) throw invalidParameter(name);
    return value;
  };
  const status = one('status', ['REQUESTED', 'WITHDRAWN', 'COMPLETED'] as const) ?? 'REQUESTED';
  const kind = one('kind', KINDS);
  const pending = one('withdrawal_pending', ['true', 'false'] as const);
  const date = businessDateOf(state, access.organisation.id);
  const rows = exitsOf(context).flatMap((exit) => {
    const member = state.members?.find(({ id }) => id === exit.memberId);
    const waits = exit.status === 'REQUESTED' && exit.withdrawal !== undefined;
    return member?.organisationId === access.organisation.id &&
      canSee(visibility, member.homeBranchId) &&
      exit.status === status &&
      (!kind || exit.kind === kind) &&
      (!pending || waits === (pending === 'true'))
      ? [{ exit, member, waits }]
      : [];
  });
  rows.sort((a, b) => a.exit.effectiveOn.localeCompare(b.exit.effectiveOn));
  const page = pageOf(rows, query);
  sendNamed(context, {
    ...page,
    items: page.items.map(({ exit, member, waits }) => ({
      id: exit.id,
      member_id: member.id,
      member_number: member.memberNumber,
      display_name: member.displayName,
      member_status: member.status,
      kind: exit.kind,
      status: exit.status,
      effective_on: wireOf(exit.effectiveOn),
      days_remaining:
        exit.status === 'REQUESTED' && date !== null
          ? Math.max(0, daysBetween(date, exit.effectiveOn))
          : null,
      withdrawal_pending: waits,
      requested_by: exit.requestedBy,
      requested_at: exit.requestedAt,
      row_version: exit.rowVersion,
    })),
  });
}

function list(context: RouteContext): void {
  const { access, member } = visibleMember(context);
  const own = exitsOf(context)
    .filter(({ memberId }) => memberId === member.id)
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  const page = pageOf(own, context.query);
  sendNamed(context, {
    ...page,
    items: page.items.map((exit) => wireExit(context, access, exit)),
  });
}

const mutationOf = (exit: FakeMemberExit) => ({
  id: exit.id,
  member_id: exit.memberId,
  status: exit.status,
  row_version: exit.rowVersion,
});

function requireIds(context: RouteContext, ...names: string[]): void {
  for (const name of names) {
    if (!UUID_PATTERN.test(context.params[name] ?? '')) throw invalidParameter(name);
  }
}

function referenceOf(kind: FakeMemberExit['kind'], stated: unknown): string | undefined {
  if (stated === undefined || stated === null) return undefined;
  if (typeof stated !== 'string' || stated.length > 100) {
    throw problem(400, 'validation_failed', 'Validation failed.');
  }
  if (kind !== 'EXPELLED') throw refuse(422, 'exit_evidence_not_allowed');
  if (stated.trim() === '') throw refuse(422, 'exit_resolution_invalid');
  return stated.trim();
}

function datesOf(
  context: RouteContext,
  member: FakeMember,
  { kind, stated, date }: { kind: FakeMemberExit['kind']; stated?: string; date: string },
) {
  if (kind !== 'VOLUNTARY') {
    if (stated !== undefined && stated !== date) throw refuse(422, 'exit_notice_date_invalid');
    return { noticeGivenOn: date, effectiveOn: date };
  }
  const noticeGivenOn = stated ?? date;
  if (noticeGivenOn > date || noticeGivenOn < isoOfWire(member.admittedOn ?? '14-01-2026')) {
    throw refuse(422, 'exit_notice_date_invalid');
  }
  const bylaws = bylawsInForce(context.state, member.organisationId, date);
  if (!bylaws) throw refuse(409, 'bylaw_version_missing');
  const end = Date.parse(noticeGivenOn) + bylaws.parameters.exit_notice_days * DAY_MS;
  return { noticeGivenOn, effectiveOn: new Date(end).toISOString().slice(0, 10) };
}

async function request(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CHANGE]);
  requireIds(context, 'member_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['kind', 'notice_given_on', 'resolution_reference', 'row_version']);
  const kind = KINDS.find((known) => known === body.kind);
  const stated = body.notice_given_on;
  if (!kind || (stated !== undefined && (typeof stated !== 'string' || !isWireDate(stated)))) {
    throw problem(400, 'validation_failed', 'Validation failed.');
  }
  const rowVersion = versionOf(body);
  requireTenantContext(access);
  sendIdempotentWith(context, raw, () => {
    const member = mutableMember(context, access, CHANGE);
    requireState(member, rowVersion, LEAVES_FROM, 'member.exit_not_allowed');
    if (kind === 'DECEASED' && member.memberType !== 'INDIVIDUAL') {
      throw refuse(422, 'exit_kind_not_allowed');
    }
    const waits = context.state.statusRequests?.some(
      ({ memberId, status }) => memberId === member.id && status === 'PENDING',
    );
    if (waits) throw refuse(409, 'status_request_pending');
    const date = today(context, access);
    const resolutionReference = referenceOf(kind, body.resolution_reference);
    const exit: FakeMemberExit = {
      id: randomUUID(),
      memberId: member.id,
      kind,
      status: 'REQUESTED',
      ...datesOf(context, member, {
        kind,
        date,
        ...(typeof stated === 'string' && { stated: isoOfWire(stated) }),
      }),
      previousStatus: member.status,
      ...(resolutionReference && { resolutionReference }),
      requestedBy: access.membership.userId,
      requestedAt: new Date().toISOString(),
      rowVersion: 0,
    };
    const from = member.status === 'ACTIVE' ? '' : `_${member.status}`;
    exitsOf(context).push(exit);
    move(context, access, member, {
      transition: `REQUEST_EXIT${from}`,
      to: 'EXITING',
      action: 'member.exit_request',
      reason: null,
    });
    return { status: 201, body: mutationOf(exit) };
  });
}

/** The member, then their open exit at the version the caller read (`MemberExitLock`). */
function inHand(context: RouteContext, access: AccessContext, code: string, rowVersion: number) {
  const member = mutableMember(context, access, code);
  const exit = exitsOf(context).find(
    ({ id, memberId }) => id === context.params.exit_id && memberId === member.id,
  );
  if (!exit) throw problem(404, 'resource_not_found', 'The requested resource was not found.');
  if (exit.status !== 'REQUESTED') throw refuse(409, 'exit_not_pending');
  if (exit.rowVersion !== rowVersion) throw refuse(409, 'exit_stale');
  return { member, exit };
}

interface Hand {
  access: AccessContext;
  member: FakeMember;
  exit: FakeMemberExit;
  body: Record<string, unknown>;
}

/** One act on an open exit; `apply` answers the audit row's action. */
function act(
  code: string,
  keys: readonly string[],
  apply: (context: RouteContext, hand: Hand) => string,
) {
  return async (context: RouteContext): Promise<void> => {
    const access = requireContext(context);
    requireAuthority(access, [code]);
    requireIds(context, 'member_id', 'exit_id');
    const raw = await readBody(context.req);
    const body = objectBody(raw, ['row_version', ...keys]);
    const rowVersion = versionOf(body);
    if (keys.includes('reason')) required(body.reason, 500);
    if (keys.includes('resolution_reference')) required(body.resolution_reference, 100);
    requireTenantContext(access);
    sendIdempotent(context, raw, () => {
      const { member, exit } = inHand(context, access, code, rowVersion);
      const action = apply(context, { access, member, exit, body });
      exit.rowVersion += 1;
      recordMemberEvent(context, access, member, action);
      return mutationOf(exit);
    });
  };
}

async function upload(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CHANGE]);
  requireIds(context, 'member_id', 'exit_id');
  const { type, rowVersion, fingerprint, store } = await readUpload(context, access);
  sendIdempotent(
    context,
    fingerprint,
    () => {
      const { member, exit } = inHand(context, access, CHANGE, rowVersion);
      if (EVIDENCE[type] !== exit.kind) throw refuse(422, 'exit_evidence_not_allowed');
      const file = { ...store(), uploadedBy: access.membership.userId };
      const field = type === 'DEATH_RECORD' ? 'deathRecordId' : 'signedFormId';
      member.documents = [...(member.documents ?? []).filter(({ id }) => id !== exit[field]), file];
      exit[field] = file.id;
      exit.rowVersion += 1;
      recordMemberEvent(context, access, member, 'member.document_upload');
      return { ...mutationOf(exit), document_id: file.id };
    },
    201,
  );
}

/** The member goes back to what they were, and the files are no longer evidence. */
function end(context: RouteContext, { access, member, exit }: Hand): void {
  const { previousStatus } = exit;
  const held = [exit.deathRecordId, exit.signedFormId];
  member.documents = member.documents?.filter(({ id }) => !held.includes(id));
  move(context, access, member, {
    transition: `WITHDRAW_EXIT_TO_${previousStatus}`,
    to: previousStatus,
    action: 'member.transition',
    reason: exit.withdrawal?.reason ?? null,
  });
  Object.assign(exit, {
    status: 'WITHDRAWN',
    decidedBy: access.membership.userId,
    decidedAt: new Date().toISOString(),
  });
}

function withdraw(context: RouteContext, hand: Hand): string {
  const { access, exit, body } = hand;
  if (exit.withdrawal) throw refuse(409, 'exit_withdrawal_pending');
  const date = today(context, access);
  exit.withdrawal = {
    requestedBy: access.membership.userId,
    requestedAt: new Date().toISOString(),
    reason: String(body.reason),
  };
  if (date >= exit.effectiveOn) return 'member.exit_withdraw_request';
  end(context, hand);
  return 'member.exit_withdraw';
}

/** The cancellation that waits, decided by somebody else unless the switch is off. */
function waiting(context: RouteContext, { access, exit }: Hand) {
  if (!exit.withdrawal) throw refuse(409, 'exit_withdrawal_not_pending');
  const second = makerCheckerRequired(
    context.state,
    access.organisation.id,
    'require_maker_checker_for_member_exit_cancellation',
  );
  if (second && exit.withdrawal.requestedBy === access.membership.userId) {
    throw refuse(403, 'exit_checker_is_requester');
  }
  return exit.withdrawal;
}

function drop(
  { access, exit }: Hand,
  asked: NonNullable<FakeMemberExit['withdrawal']>,
  outcome: 'REJECTED' | 'TAKEN_BACK',
  rejectionReason: string | null,
): void {
  (exit.dropped ??= []).push({
    ...asked,
    outcome,
    decidedBy: access.membership.userId,
    decidedAt: new Date().toISOString(),
    rejectionReason,
  });
  exit.withdrawal = undefined;
}

/** `MemberExitCompletionService`: the maker first, then each thing that stands in the way. */
function complete(context: RouteContext, { access, member, exit }: Hand): string {
  const { userId } = access.membership;
  const makers = makersOf(context.state, exit);
  const second = makerCheckerRequired(
    context.state,
    access.organisation.id,
    'require_maker_checker_for_member_exit_completion',
  );
  if (second && makers.includes(userId)) throw refuse(403, 'exit_checker_is_requester');
  const date = today(context, access);
  if (date < exit.effectiveOn) throw refuse(409, 'exit_notice_not_ended');
  if (exit.withdrawal) throw refuse(409, 'exit_withdrawal_pending');
  const waits = (rows: readonly { memberId: string; status: string }[] = []) =>
    rows.some(({ memberId, status }) => memberId === member.id && status === 'PENDING');
  if (waits(context.state.statusRequests)) throw refuse(409, 'status_request_pending');
  if (waits(context.state.memberChanges)) throw refuse(409, 'change_pending');
  if (missingEvidence(context, exit, access.organisation.id).length > 0) {
    throw refuse(409, 'exit_evidence_missing');
  }
  member.employments = member.employments?.map((job) => ({
    ...job,
    toDate: job.toDate ?? wireOf(date),
  }));
  move(context, access, member, {
    transition: 'COMPLETE_EXIT',
    to: 'EXITED',
    action: 'member.transition',
    reason: null,
  });
  Object.assign(exit, {
    status: 'COMPLETED',
    decidedBy: userId,
    decidedAt: new Date().toISOString(),
  });
  return 'member.exit_complete';
}

export const memberExitRoutes: Route[] = [
  route('GET', '/api/v1/member-exits', queue),
  route('POST', `${EXIT}/complete`, act(APPROVE, [], complete)),
  route('GET', PATH, list),
  route('POST', PATH, request),
  route(
    'POST',
    `${EXIT}/resolution`,
    act(CHANGE, ['resolution_reference'], (_context, { access, exit, body }) => {
      exit.resolutionBy = access.membership.userId;
      exit.resolutionReference = referenceOf(exit.kind, body.resolution_reference);
      return 'member.exit_resolution';
    }),
  ),
  route('POST', `${EXIT}/documents/:document_type`, upload),
  route('POST', `${EXIT}/withdraw`, act(CHANGE, ['reason'], withdraw)),
  route(
    'POST',
    `${EXIT}/withdrawal/approve`,
    act(APPROVE, [], (context, hand) => {
      waiting(context, hand);
      end(context, hand);
      return 'member.exit_withdraw';
    }),
  ),
  route(
    'POST',
    `${EXIT}/withdrawal/reject`,
    act(APPROVE, ['reason'], (context, hand) => {
      drop(hand, waiting(context, hand), 'REJECTED', String(hand.body.reason));
      return 'member.exit_withdraw_reject';
    }),
  ),
  route(
    'POST',
    `${EXIT}/withdrawal/cancel`,
    act(CHANGE, [], (_context, hand) => {
      const { access, exit } = hand;
      if (!exit.withdrawal) throw refuse(409, 'exit_withdrawal_not_pending');
      if (exit.withdrawal.requestedBy !== access.membership.userId) {
        throw refuse(403, 'exit_withdrawal_not_requester');
      }
      drop(hand, exit.withdrawal, 'TAKEN_BACK', null);
      return 'member.exit_withdraw_cancel';
    }),
  ),
];
