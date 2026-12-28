import { randomUUID } from 'node:crypto';
import { canSee, requireAuthority, requireContext, requireTenantContext } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody } from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeMember, FakeStatusRequest } from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';
import { move, requireState } from './member-applications.mts';
import {
  invalidParameter,
  mutableMember,
  recordMemberEvent,
  required,
  requireView,
  versionOf,
  visibleMember,
} from './members.mts';
import { makerCheckerRequired } from './settings.mts';

/**
 * Suspending a member, lifting a suspension and reactivating (platform #547,
 * `MemberStatusController`, `MemberStatusQueueController`), in `MemberStatusService`'s order.
 */

const PATH = '/api/v1/members/:member_id/status-requests';
const CHANGE = 'member_status.change';
const APPROVE = 'member_status.approve';
const STATUSES: readonly FakeStatusRequest['status'][] = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
];
const KINDS: Record<
  FakeStatusRequest['kind'],
  { from: FakeMember['status']; to: FakeMember['status']; transition: string }
> = {
  SUSPEND: { from: 'ACTIVE', to: 'SUSPENDED', transition: 'SUSPEND' },
  LIFT: { from: 'SUSPENDED', to: 'ACTIVE', transition: 'LIFT_SUSPENSION' },
  REACTIVATE: { from: 'DORMANT', to: 'ACTIVE', transition: 'REACTIVATE' },
};
const isKind = (value: unknown): value is FakeStatusRequest['kind'] =>
  typeof value === 'string' && Object.hasOwn(KINDS, value);

const refuse = (status: number, code: string) => problem(status, `member.${code}`, 'Not accepted.');
const requestsOf = ({ state }: RouteContext) => (state.statusRequests ??= []);

function list(context: RouteContext): void {
  const { member } = visibleMember(context);
  const own = requestsOf(context)
    .filter(({ memberId }) => memberId === member.id)
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  const page = pageOf(own, context.query);
  sendNamed(context, {
    ...page,
    items: page.items.map((request) => ({
      id: request.id,
      member_id: request.memberId,
      kind: request.kind,
      status: request.status,
      reason: request.reason,
      requested_by: request.requestedBy,
      requested_at: request.requestedAt,
      decided_by: request.decidedBy ?? null,
      decided_at: request.decidedAt ?? null,
      decision_reason: request.decisionReason ?? null,
      row_version: request.rowVersion,
    })),
  });
}

/** One state at a time, `PENDING` unless named, the oldest first. */
function queue(context: RouteContext): void {
  const access = requireContext(context);
  const { query, state } = context;
  const status = STATUSES.find((known) => known === (query.get('status') ?? 'PENDING'));
  if (status === undefined) throw invalidParameter('status');
  const kind = query.get('kind');
  if (kind !== null && !isKind(kind)) throw invalidParameter('kind');
  const visibility = requireView(access);
  const rows = requestsOf(context)
    .flatMap((request) => {
      const member = state.members?.find(({ id }) => id === request.memberId);
      return member?.organisationId === access.organisation.id &&
        canSee(visibility, member.homeBranchId) &&
        request.status === status &&
        (kind === null || request.kind === kind)
        ? [{ request, member }]
        : [];
    })
    .sort((a, b) => a.request.requestedAt.localeCompare(b.request.requestedAt));
  const page = pageOf(rows, query);
  sendNamed(context, {
    ...page,
    items: page.items.map(({ request, member }) => ({
      id: request.id,
      member_id: member.id,
      member_number: member.memberNumber,
      display_name: member.displayName,
      member_status: member.status,
      kind: request.kind,
      status: request.status,
      requested_by: request.requestedBy,
      requested_at: request.requestedAt,
      row_version: request.rowVersion,
    })),
  });
}

const mutationOf = (request: FakeStatusRequest) => ({
  id: request.id,
  member_id: request.memberId,
  status: request.status,
  row_version: request.rowVersion,
});

function requireIds(context: RouteContext, ...names: string[]): void {
  for (const name of names) {
    if (!UUID_PATTERN.test(context.params[name] ?? '')) throw invalidParameter(name);
  }
}

async function ask(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CHANGE]);
  requireIds(context, 'member_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['kind', 'reason', 'row_version']);
  const { kind } = body;
  if (!isKind(kind)) throw problem(400, 'validation_failed', 'Validation failed.');
  const reason = required(body.reason, 500);
  const rowVersion = versionOf(body);
  requireTenantContext(access);
  sendIdempotentWith(context, raw, () => {
    const member = mutableMember(context, access, CHANGE);
    requireState(member, rowVersion, [KINDS[kind].from], 'member.status_request_not_allowed');
    const waits = requestsOf(context).some(
      ({ memberId, status }) => memberId === member.id && status === 'PENDING',
    );
    if (waits) throw refuse(409, 'status_request_pending');
    const request: FakeStatusRequest = {
      id: randomUUID(),
      memberId: member.id,
      kind,
      status: 'PENDING',
      reason,
      requestedBy: access.membership.userId,
      requestedAt: new Date().toISOString(),
      rowVersion: 0,
    };
    requestsOf(context).push(request);
    recordMemberEvent(context, access, member, 'member.status_request');
    return { status: 201, body: mutationOf(request) };
  });
}

type Verb = 'approve' | 'reject' | 'withdraw';
const OUTCOMES = { approve: 'APPROVED', reject: 'REJECTED', withdraw: 'WITHDRAWN' } as const;

function requireWho(
  context: RouteContext,
  access: AccessContext,
  verb: Verb,
  request: FakeStatusRequest,
): void {
  const own = request.requestedBy === access.membership.userId;
  if (verb === 'withdraw') {
    if (!own) throw refuse(403, 'status_request_not_requester');
    return;
  }
  const second = makerCheckerRequired(
    context.state,
    access.organisation.id,
    'require_maker_checker_for_member_status',
  );
  if (own && second) throw refuse(403, 'status_checker_is_requester');
}

/** One act on a request: the member, the request, who may, then what it does. */
function act(verb: Verb) {
  return async (context: RouteContext): Promise<void> => {
    const code = verb === 'withdraw' ? CHANGE : APPROVE;
    const access = requireContext(context);
    requireAuthority(access, [code]);
    requireIds(context, 'member_id', 'request_id');
    const raw = await readBody(context.req);
    const body = objectBody(raw, ['row_version', ...(verb === 'reject' ? ['reason'] : [])]);
    const rowVersion = versionOf(body);
    const decisionReason = verb === 'reject' ? required(body.reason, 500) : null;
    requireTenantContext(access);
    sendIdempotentWith(context, raw, () => {
      const member = mutableMember(context, access, code);
      const request = requestsOf(context).find(
        ({ id, memberId }) => id === context.params.request_id && memberId === member.id,
      );
      if (!request) {
        throw problem(404, 'resource_not_found', 'The requested resource was not found.');
      }
      if (request.status !== 'PENDING') throw refuse(409, 'status_request_not_pending');
      if (request.rowVersion !== rowVersion) throw refuse(409, 'status_request_stale');
      requireWho(context, access, verb, request);
      if (verb === 'approve') {
        const { from, to, transition } = KINDS[request.kind];
        requireState(member, member.rowVersion, [from], 'member.status_request_not_allowed');
        move(context, access, member, {
          transition,
          to,
          action: 'member.status_approve',
          reason: request.reason,
        });
      } else {
        recordMemberEvent(context, access, member, `member.status_${verb}`);
      }
      Object.assign(request, {
        status: OUTCOMES[verb],
        decidedBy: access.membership.userId,
        decidedAt: new Date().toISOString(),
        decisionReason,
        rowVersion: request.rowVersion + 1,
      });
      return { status: 200, body: mutationOf(request) };
    });
  };
}

export const memberStatusRoutes: Route[] = [
  route('GET', '/api/v1/member-status-requests', queue),
  route('GET', PATH, list),
  route('POST', PATH, ask),
  route('POST', `${PATH}/:request_id/approve`, act('approve')),
  route('POST', `${PATH}/:request_id/reject`, act('reject')),
  route('POST', `${PATH}/:request_id/withdraw`, act('withdraw')),
];
