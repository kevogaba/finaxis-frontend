import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { recordAuditEvent } from '../audit-log.mts';
import { objectBody, pageOf, problem, readBody, sendJson } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeDataRequest, FakeMember } from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import { invalidBody, invalidParameter, isoOfWire, required } from './members.mts';

/**
 * What members ask about their own data (platform pull request 780, `DataSubjectRequestController`).
 * Every route is checked tenant-wide. The pack states no response period, as no seeded one does.
 */

const PATH = '/api/v1/data-subject-requests';
const VIEW = 'data_subject_request.view';
const MANAGE = 'data_subject_request.manage';
const APPROVE = 'data_subject_request.approve';
const ERASED = '[erased]';
const RETENTION = 'member_exited_retention_years';

/** A wire date and an ISO one are each other's mirror. */
const wireOfIso = isoOfWire;

export const isErased = (member: FakeMember) => member.displayName === ERASED;

function requireAct(context: RouteContext, code: string): AccessContext {
  const access = requireContext(context);
  requireAuthority(access, [code]);
  requireTenantContext(access);
  requirePermission(access, code);
  return access;
}

function today(access: AccessContext): string {
  const date = businessDateOf(access.state, access.organisation.id);
  if (date === null) throw problem(409, 'member.business_date_missing', 'No business date.');
  return date;
}

const requestsOf = ({ state, organisation }: AccessContext) =>
  (state.dataRequests ??= []).filter(({ organisationId }) => organisationId === organisation.id);

const memberOf = ({ state, organisation }: AccessContext, id: string) =>
  state.members?.find((member) => member.id === id && member.organisationId === organisation.id);

const notFound = () => problem(404, 'resource_not_found', 'The requested resource was not found.');

function requestId({ params }: RouteContext): string {
  const id = params.request_id ?? '';
  if (!UUID_PATTERN.test(id)) throw invalidParameter('request_id');
  return id;
}

function requestOf(access: AccessContext, id: string): FakeDataRequest {
  const request = requestsOf(access).find((candidate) => candidate.id === id);
  if (!request) throw notFound();
  return request;
}

const isOverdue = (request: FakeDataRequest, day: string) =>
  request.status === 'OPEN' && request.dueOn !== null && request.dueOn < day;

const wire = (access: AccessContext, request: FakeDataRequest, day: string) => ({
  id: request.id,
  member_id: request.memberId,
  ...whose(memberOf(access, request.memberId)),
  kind: request.kind,
  status: request.status,
  received_on: wireOfIso(request.receivedOn),
  due_on: request.dueOn && wireOfIso(request.dueOn),
  overdue: isOverdue(request, day),
  outcome_code: request.outcomeCode,
  refusal_reason: request.refusalReason,
  recorded_by: request.recordedBy,
  completed_by: request.completedBy,
  completed_at: request.completedAt,
});

const whose = (member: FakeMember | undefined) => ({
  member_number: member?.memberNumber ?? null,
  display_name: member?.displayName ?? null,
});

const receipt = ({ id, status, rowVersion }: FakeDataRequest) => ({
  id,
  status,
  row_version: rowVersion,
});

function list(context: RouteContext): void {
  const access = requireAct(context, VIEW);
  const { query } = context;
  const status = query.get('status');
  const overdue = query.get('overdue');
  if (status !== null && !['OPEN', 'COMPLETED', 'REFUSED'].includes(status)) {
    throw invalidParameter('status');
  }
  if (overdue !== null && overdue !== 'true' && overdue !== 'false') {
    throw invalidParameter('overdue');
  }
  const day = today(access);
  const found = requestsOf(access)
    .filter(
      (request) =>
        (status === null || request.status === status) &&
        (overdue !== 'true' || isOverdue(request, day)),
    )
    .sort(
      (a, b) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999') || a.id.localeCompare(b.id),
    );
  sendNamed(
    context,
    pageOf(
      found.map((request) => wire(access, request, day)),
      query,
    ),
  );
}

function get(context: RouteContext): void {
  const access = requireAct(context, VIEW);
  const request = requestOf(access, requestId(context));
  const member = request.kind === 'ERASURE' ? memberOf(access, request.memberId) : undefined;
  sendNamed(context, {
    ...wire(access, request, today(access)),
    subject: member
      ? {
          member_number: member.memberNumber,
          display_name: member.displayName,
          status: member.status,
        }
      : null,
  });
}

/** The ISO day `years` before `day`. */
const yearsBefore = (day: string, years: number) =>
  `${String(Number(day.slice(0, 4)) - years)}${day.slice(4)}`;

function retentionYears({ state, organisation }: AccessContext): number | null {
  const stored = state.tenantSettings.find(
    ({ organisationId, key }) => organisationId === organisation.id && key === RETENTION,
  );
  return stored ? Number(stored.value) : null;
}

/** Applications closed a year ago or more, and former members past the stated period. */
function isExpired(access: AccessContext, member: FakeMember, day: string): boolean {
  if (member.closedOn === undefined || isErased(member)) return false;
  if (member.status === 'EXITED') {
    const years = retentionYears(access);
    return years !== null && member.closedOn <= yearsBefore(day, years);
  }
  return (
    ['REJECTED', 'WITHDRAWN'].includes(member.status) && member.closedOn <= yearsBefore(day, 1)
  );
}

const daysAfter = (iso: string, days: number) =>
  new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);

/** The days the pack gives; the seeded packs give none. */
function responsePeriod(context: RouteContext): void {
  const access = requireAct(context, MANAGE);
  sendJson(context.res, 200, { response_days: access.state.dataRequestDays ?? null });
}

function expired(context: RouteContext): void {
  const access = requireAct(context, VIEW);
  const day = today(access);
  const records = (access.state.members ?? [])
    .filter(
      (member) =>
        member.organisationId === access.organisation.id && isExpired(access, member, day),
    )
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((member) => ({
      member_id: member.id,
      ...whose(member),
      member_status: member.status,
      closed_on: wireOfIso(member.closedOn ?? ''),
    }));
  sendNamed(context, pageOf(records, context.query));
}

function audit(access: AccessContext, memberId: string, action: string, refusal?: string): void {
  recordAuditEvent(access.state, access, {
    entityType: 'MEMBER',
    entityId: memberId,
    action,
    reason: null,
    severity: 'HIGH',
    ...(refusal ? { outcome: 'DENIED', metadata: { refusalCode: refusal } } : {}),
  });
}

/** An optional `dd-MM-yyyy` date, as ISO. */
function dateField(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !/^\d{2}-\d{2}-\d{4}$/.test(value)) throw invalidBody();
  return isoOfWire(value);
}

async function open(context: RouteContext): Promise<void> {
  requireAuthority(requireContext(context), [MANAGE]);
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['member_id', 'kind', 'received_on', 'due_on']);
  const kind = (
    ['ACCESS', 'RECTIFICATION', 'ERASURE', 'OBJECTION', 'CONSENT_WITHDRAWAL'] as const
  ).find((known) => known === body.kind);
  const memberId = required(body.member_id, 36);
  if (!kind || !UUID_PATTERN.test(memberId)) throw invalidBody();
  const receivedOn = dateField(body.received_on);
  const dueOn = dateField(body.due_on);
  const access = requireAct(context, MANAGE);
  sendIdempotent(
    context,
    raw,
    () => {
      if (kind === 'CONSENT_WITHDRAWAL') {
        throw problem(422, 'data_subject_request.kind_not_allowed', 'Not accepted.');
      }
      const member = memberOf(access, memberId);
      if (!member) throw notFound();
      if (isErased(member)) throw problem(409, 'member.erased', 'Erased.');
      const day = today(access);
      const received = receivedOn ?? day;
      if (received > day) {
        throw problem(422, 'data_subject_request.received_on_invalid', 'After the business date.');
      }
      const { dataRequestDays } = access.state;
      const given = dataRequestDays === undefined ? null : daysAfter(received, dataRequestDays);
      if (given !== null && dueOn !== null && dueOn !== given) {
        throw problem(422, 'data_subject_request.due_date_set_by_pack', 'Another date.');
      }
      const due = given ?? dueOn;
      if (due === null) {
        throw problem(422, 'data_subject_request.due_date_required', 'State the due date.');
      }
      if (due < received) {
        throw problem(422, 'data_subject_request.due_date_invalid', 'Before the receipt.');
      }
      const request: FakeDataRequest = {
        id: randomUUID(),
        organisationId: access.organisation.id,
        memberId,
        kind,
        status: 'OPEN',
        receivedOn: received,
        dueOn: due,
        outcomeCode: null,
        refusalReason: null,
        recordedBy: access.membership.userId,
        completedBy: null,
        completedAt: null,
        rowVersion: 0,
      };
      (access.state.dataRequests ??= []).push(request);
      audit(access, memberId, 'data_subject_request.open');
      return receipt(request);
    },
    201,
  );
}

function requireOpen(request: FakeDataRequest): void {
  if (request.status !== 'OPEN') {
    throw problem(409, 'data_subject_request.not_open', 'The request has been answered.');
  }
}

const wrongKind = () => problem(409, 'data_subject_request.wrong_kind', 'Not for this kind.');

function answer(
  access: AccessContext,
  request: FakeDataRequest,
  values: Pick<FakeDataRequest, 'status' | 'outcomeCode' | 'refusalReason'>,
): FakeDataRequest {
  return Object.assign(request, values, {
    completedBy: access.membership.userId,
    completedAt: new Date().toISOString(),
    rowVersion: request.rowVersion + 1,
  });
}

async function complete(context: RouteContext): Promise<void> {
  requireAuthority(requireContext(context), [MANAGE]);
  const id = requestId(context);
  const raw = await readBody(context.req);
  const outcome = (['FULFILLED', 'PARTLY_FULFILLED', 'NO_ACTION_NEEDED', 'ERASED'] as const).find(
    (known) => known === objectBody(raw, ['outcome_code']).outcome_code,
  );
  if (!outcome) throw invalidBody();
  const access = requireAct(context, MANAGE);
  sendIdempotent(
    context,
    raw,
    () => {
      const request = requestOf(access, id);
      requireOpen(request);
      if (request.kind === 'ERASURE' || outcome === 'ERASED') throw wrongKind();
      answer(access, request, { status: 'COMPLETED', outcomeCode: outcome, refusalReason: null });
      audit(access, request.memberId, 'data_subject_request.complete');
      return receipt(request);
    },
    200,
  );
}

async function refuse(context: RouteContext): Promise<void> {
  requireAuthority(requireContext(context), [MANAGE]);
  const id = requestId(context);
  const raw = await readBody(context.req);
  const { reason } = objectBody(raw, ['reason']);
  if (typeof reason !== 'string' || reason.length > 500) throw invalidBody();
  const access = requireAct(context, MANAGE);
  sendIdempotent(
    context,
    raw,
    () => {
      if (reason.trim() === '') {
        throw problem(422, 'data_subject_request.reason_invalid', 'State a reason.');
      }
      const request = requestOf(access, id);
      requireOpen(request);
      answer(access, request, {
        status: 'REFUSED',
        outcomeCode: null,
        refusalReason: reason.trim(),
      });
      audit(access, request.memberId, 'data_subject_request.refuse');
      return receipt(request);
    },
    200,
  );
}

/** Part of the platform's file: the page hands it on unread. */
function exportData(context: RouteContext): void {
  const access = requireAct(context, MANAGE);
  const request = requestOf(access, requestId(context));
  if (request.kind !== 'ACCESS') throw wrongKind();
  requireOpen(request);
  const member = memberOf(access, request.memberId);
  if (!member) throw notFound();
  if (isErased(member)) throw problem(409, 'member.erased', 'Erased.');
  audit(access, member.id, 'member.data_export');
  sendJson(
    context.res,
    200,
    {
      member: {
        id: member.id,
        member_number: member.memberNumber,
        display_name: member.displayName,
        status: member.status,
      },
      identifiers: (member.identifiers ?? []).map(({ type, value }) => ({
        identifier_type: type,
        value,
      })),
    },
    { 'Content-Disposition': `attachment; filename="data-export-${request.id}.json"` },
  );
}

/** `ErasureEligibility`, in its order. */
function erasureRefusal(access: AccessContext, member: FakeMember, day: string): string | null {
  if (isErased(member)) return 'already_erased';
  if (['ACTIVE', 'DORMANT', 'SUSPENDED', 'EXITING'].includes(member.status)) {
    return 'current_member';
  }
  if (['SUBMITTED', 'UNDER_REVIEW', 'APPROVED'].includes(member.status)) {
    return 'application_in_progress';
  }
  if (member.status !== 'EXITED') return null;
  if (retentionYears(access) === null) return 'retention_not_configured';
  return isExpired(access, member, day) ? null : 'retention_not_elapsed';
}

function erase(access: AccessContext, member: FakeMember): void {
  Object.assign(member, {
    displayName: ERASED,
    person: undefined,
    identifiers: [],
    addresses: [],
    relatedParties: [],
    employments: [],
    documents: [],
    statusReason: undefined,
    transitions: member.transitions?.map((entry) => ({ ...entry, reason: null })),
    rowVersion: member.rowVersion + 1,
  });
  for (const other of access.state.members ?? []) {
    other.signatories = other.signatories?.filter(({ memberId }) => memberId !== member.id);
  }
}

async function approveErasure(context: RouteContext): Promise<void> {
  requireAuthority(requireContext(context), [APPROVE]);
  const id = requestId(context);
  const raw = await readBody(context.req);
  const confirmation = required(objectBody(raw, ['confirmation']).confirmation, 400).trim();
  const access = requireAct(context, APPROVE);
  sendIdempotent(
    context,
    raw,
    () => {
      const request = requestOf(access, id);
      requireOpen(request);
      if (request.kind !== 'ERASURE') throw wrongKind();
      const member = memberOf(access, request.memberId);
      if (!member) throw notFound();
      const deny = (status: number, code: string) => {
        audit(access, member.id, 'member.erase', code);
        return problem(status, code, 'Not erased.');
      };
      if (request.recordedBy === access.membership.userId) {
        throw deny(403, 'data_subject_request.approver_is_requester');
      }
      const refusal = erasureRefusal(access, member, today(access));
      if (refusal !== null) throw deny(409, `member.erasure_${refusal}`);
      const matches = member.memberNumber
        ? confirmation === member.memberNumber
        : confirmation.toLowerCase() === member.displayName.toLowerCase();
      if (!matches) throw deny(422, 'member.erasure_confirmation_mismatch');
      erase(access, member);
      const done = { status: 'COMPLETED', refusalReason: null } as const;
      answer(access, request, { ...done, outcomeCode: 'ERASED' });
      for (const other of requestsOf(access)) {
        if (other.memberId === member.id && other.status === 'OPEN') {
          answer(access, other, { ...done, outcomeCode: 'NO_ACTION_NEEDED' });
        }
      }
      audit(access, member.id, 'member.erase');
      return receipt(request);
    },
    200,
  );
}

export const dataRequestRoutes: Route[] = [
  route('GET', PATH, list),
  route('POST', PATH, open),
  route('GET', `${PATH}/expired-records`, expired),
  route('GET', `${PATH}/response-period`, responsePeriod),
  route('GET', `${PATH}/:request_id`, get),
  route('GET', `${PATH}/:request_id/export`, exportData),
  route('POST', `${PATH}/:request_id/complete`, complete),
  route('POST', `${PATH}/:request_id/refuse`, refuse),
  route('POST', `${PATH}/:request_id/approve-erasure`, approveErasure),
];
