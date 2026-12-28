import { randomUUID } from 'node:crypto';
import {
  branchVisibility,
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
import type { FakeEmployer } from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';
import { makerCheckerRequired } from './settings.mts';

/**
 * The institution's employers (platform pull request 775, V84, `EmployerController`). Mirrors the
 * platform's answers and check order: the request's shape, the route's own code in the selected
 * context, the code and its view tenant-wide, then the employer, its version and what waits.
 */

const PATH = '/api/v1/tenant/employers';
const VIEW = 'employer.view';
const MANAGE = 'employer.manage';
const APPROVE = 'employer.approve';
const STATUSES: readonly FakeEmployer['status'][] = [
  'PENDING_APPROVAL',
  'ACTIVE',
  'INACTIVE',
  'REJECTED',
  'WITHDRAWN',
];
const CODE = /^(?=.*[A-Z0-9])[A-Z0-9/.-]{1,40}$/;
/** A control character or an invisible formatting one. */
const HIDDEN = /[\p{Cc}\p{Cf}]/u;

const ended = (employer: FakeEmployer) =>
  employer.status === 'REJECTED' || employer.status === 'WITHDRAWN';

const waits = (employer: FakeEmployer) =>
  employer.status === 'PENDING_APPROVAL' ||
  employer.proposedName !== null ||
  employer.proposedStatus !== null;

const wire = (employer: FakeEmployer) => ({
  id: employer.id,
  code: employer.code,
  name: employer.name,
  check_off_code: employer.checkOffCode,
  status: employer.status,
  proposed_name: employer.proposedName,
  proposed_check_off_code: employer.proposedCheckOffCode,
  proposed_status: employer.proposedStatus,
  proposed_by: employer.proposedBy,
  decided_by: employer.decidedBy,
  decided_at: employer.decidedAt,
  decision_reason: employer.decisionReason,
  proposal_withdrawn: employer.proposalWithdrawn,
  row_version: employer.rowVersion,
});

const employersOf = (access: AccessContext): FakeEmployer[] =>
  (access.state.employers ??= []).filter(
    (employer) => employer.organisationId === access.organisation.id,
  );

const valueInvalid = () =>
  problem(422, 'member.employer_value_invalid', 'A value of the employer is invalid.');

/** The view held anywhere reads the whole register: an employer has no branch. */
function requireView(access: AccessContext): void {
  requireTenantContext(access);
  const held = branchVisibility(access, VIEW);
  if (held !== 'all' && held.size === 0) {
    throw problem(403, 'forbidden', `Missing permission: ${VIEW}.`);
  }
}

function listEmployers(context: RouteContext): void {
  const access = requireContext(context);
  const { query } = context;
  const status = query.get('status');
  const pending = query.get('pending');
  if (status !== null && !STATUSES.some((value) => value === status)) {
    throw problem(400, 'invalid_parameter', 'Invalid status.');
  }
  if (pending !== null && pending !== 'true' && pending !== 'false') {
    throw problem(400, 'invalid_parameter', 'Invalid pending.');
  }
  requireView(access);
  const q = (query.get('q') ?? '').trim().toLowerCase();
  if (q.length > 200 || HIDDEN.test(q)) throw valueInvalid();
  const matching = employersOf(access)
    .filter(
      (employer) =>
        (status === null || employer.status === status) &&
        (pending === null || waits(employer) === (pending === 'true')) &&
        (employer.name.toLowerCase().includes(q) || employer.code.toLowerCase().includes(q)),
    )
    .sort((a, b) => a.code.localeCompare(b.code) || a.id.localeCompare(b.id));
  sendNamed(context, pageOf(matching.map(wire), query));
}

/** `EmployerController.captureOptions`: for who captures members, without the register's view. */
function captureOptions(context: RouteContext): void {
  const access = requireContext(context);
  requireTenantContext(access);
  const held = branchVisibility(access, 'member.capture');
  if (held !== 'all' && held.size === 0) {
    throw problem(403, 'forbidden', 'Missing permission: member.capture.');
  }
  const q = (context.query.get('q') ?? '').trim().toLowerCase();
  if (q.length > 200 || HIDDEN.test(q)) throw valueInvalid();
  const active = employersOf(access)
    .filter(
      ({ status, name, code }) =>
        status === 'ACTIVE' && (name.toLowerCase().includes(q) || code.toLowerCase().includes(q)),
    )
    .sort((a, b) => a.code.localeCompare(b.code))
    .map(({ id, code, name }) => ({ id, code, name }));
  sendJson(context.res, 200, pageOf(active, context.query));
}

function employerId({ params }: RouteContext): string {
  const id = params.employer_id ?? '';
  if (!UUID_PATTERN.test(id)) throw problem(400, 'invalid_parameter', 'Invalid employer_id.');
  return id;
}

function employerOf(access: AccessContext, id: string): FakeEmployer {
  const employer = employersOf(access).find((candidate) => candidate.id === id);
  if (!employer) throw problem(404, 'resource_not_found', 'Employer not found.');
  return employer;
}

function getEmployer(context: RouteContext): void {
  const access = requireContext(context);
  const id = employerId(context);
  requireView(access);
  sendNamed(context, wire(employerOf(access, id)));
}

// --- Mutations ----------------------------------------------------------------------------------

type Body = Record<string, unknown>;

const missing = (field: string) =>
  problem(400, 'validation_failed', 'Validation failed.', [
    { field, code: 'NotNull', message: 'must not be null' },
  ]);

/** A text the request's own validation bounds, as typed: present and not blank when required. */
function textField(body: Body, key: string, max: number, required: boolean): string {
  const value = body[key] ?? '';
  if (typeof value !== 'string') throw problem(400, 'invalid_json', 'Malformed request body.');
  if ((required && value.trim() === '') || value.length > max) throw missing(key);
  return value;
}

function versionField(body: Body): number {
  const value = body.row_version;
  if (typeof value !== 'number' || value < 0) throw missing('row_version');
  return value;
}

function cleanCode(value: string): string {
  const code = value.replace(/\s+/g, '').toUpperCase();
  if (!CODE.test(code)) throw valueInvalid();
  return code;
}

const cleanCheckOff = (value: string) => (value.trim() === '' ? null : cleanCode(value));

function cleanName(value: string): string {
  const name = value.trim();
  if (HIDDEN.test(name)) throw valueInvalid();
  return name;
}

function requireMutation(access: AccessContext, code: string): void {
  requireAuthority(access, [code]);
  requireTenantContext(access);
  requirePermission(access, code);
}

function audit(
  access: AccessContext,
  employer: FakeEmployer,
  verb: string,
  refusalCode?: string,
): void {
  recordAuditEvent(access.state, access, {
    entityType: 'EMPLOYER',
    entityId: employer.id,
    action: `employer.${verb}`,
    reason: null,
    severity: 'HIGH',
    ...(refusalCode ? { outcome: 'DENIED', metadata: { refusalCode } } : {}),
  });
}

/** A proposal takes the place of the last one's outcome. */
function propose(access: AccessContext, employer: FakeEmployer, values: Partial<FakeEmployer>) {
  Object.assign(employer, {
    ...values,
    proposedBy: access.claims.userId,
    decidedBy: null,
    decidedAt: null,
    decisionReason: null,
    proposalWithdrawn: false,
    rowVersion: employer.rowVersion + 1,
  });
}

async function registerEmployer(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  const body = objectBody(await readBody(context.req), ['code', 'name', 'check_off_code']);
  const typed = {
    code: textField(body, 'code', 40, true),
    name: textField(body, 'name', 200, true),
    checkOff: textField(body, 'check_off_code', 40, false),
  };
  requireMutation(access, MANAGE);
  sendIdempotent(
    context,
    body,
    () => {
      const code = cleanCode(typed.code);
      const name = cleanName(typed.name);
      const checkOffCode = cleanCheckOff(typed.checkOff);
      if (employersOf(access).some((employer) => employer.code === code && !ended(employer))) {
        throw problem(409, 'member.employer_code_taken', 'The code is taken.');
      }
      const employer: FakeEmployer = {
        id: randomUUID(),
        organisationId: access.organisation.id,
        code,
        name,
        checkOffCode,
        status: 'PENDING_APPROVAL',
        proposedName: null,
        proposedCheckOffCode: null,
        proposedStatus: null,
        proposedBy: access.claims.userId,
        decidedBy: null,
        decidedAt: null,
        decisionReason: null,
        proposalWithdrawn: false,
        rowVersion: 0,
      };
      (context.state.employers ??= []).push(employer);
      audit(access, employer, 'create');
      return wire(employer);
    },
    201,
  );
}

function requireCurrent(employer: FakeEmployer, version: number): void {
  if (employer.rowVersion !== version) {
    throw problem(409, 'member.employer_stale', 'The employer changed since it was read.');
  }
}

/** What every proposal about a registered employer checks, in the platform's order. */
function requireProposable(
  employer: FakeEmployer,
  version: number,
  statuses: readonly FakeEmployer['status'][],
): void {
  requireCurrent(employer, version);
  if (waits(employer)) {
    throw problem(409, 'member.employer_change_pending', 'A proposal is waiting already.');
  }
  if (!statuses.includes(employer.status)) {
    throw problem(409, 'member.employer_not_changeable', 'The employer cannot be changed.');
  }
}

async function changeEmployer(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  const id = employerId(context);
  const body = objectBody(await readBody(context.req), ['row_version', 'name', 'check_off_code']);
  const version = versionField(body);
  const typedName = textField(body, 'name', 200, true);
  const typedCheckOff = textField(body, 'check_off_code', 40, false);
  requireMutation(access, MANAGE);
  sendIdempotent(context, body, () => {
    const employer = employerOf(access, id);
    requireProposable(employer, version, ['ACTIVE', 'INACTIVE']);
    const proposedName = cleanName(typedName);
    const proposedCheckOffCode = cleanCheckOff(typedCheckOff);
    if (proposedName === employer.name && proposedCheckOffCode === employer.checkOffCode) {
      throw problem(422, 'member.employer_unchanged', 'Nothing changes.');
    }
    propose(access, employer, { proposedName, proposedCheckOffCode });
    audit(access, employer, 'change');
    return wire(employer);
  });
}

const statusRoute =
  (verb: 'deactivate' | 'reactivate', from: 'ACTIVE' | 'INACTIVE', to: 'ACTIVE' | 'INACTIVE') =>
  async (context: RouteContext): Promise<void> => {
    const access = requireContext(context);
    const id = employerId(context);
    const body = objectBody(await readBody(context.req), ['row_version']);
    const version = versionField(body);
    requireMutation(access, MANAGE);
    sendIdempotent(context, body, () => {
      const employer = employerOf(access, id);
      requireProposable(employer, version, [from]);
      propose(access, employer, { proposedStatus: to });
      audit(access, employer, verb);
      return wire(employer);
    });
  };

type Decision = 'approve' | 'reject' | 'withdraw';

/** What the decision leaves behind: an approval applies the proposal, the others drop it. */
function decided(employer: FakeEmployer, decision: Decision): Partial<FakeEmployer> {
  const cleared = { proposedName: null, proposedCheckOffCode: null, proposedStatus: null };
  if (employer.status === 'PENDING_APPROVAL') {
    const status = { approve: 'ACTIVE', reject: 'REJECTED', withdraw: 'WITHDRAWN' } as const;
    return { ...cleared, status: status[decision] };
  }
  if (decision !== 'approve') return cleared;
  if (employer.proposedName !== null) {
    return { ...cleared, name: employer.proposedName, checkOffCode: employer.proposedCheckOffCode };
  }
  return { ...cleared, status: employer.proposedStatus ?? employer.status };
}

function reasonOf(body: Body): string {
  const reason = textField(body, 'reason', Number.MAX_SAFE_INTEGER, false).trim();
  if (reason === '') {
    throw problem(422, 'member.employer_reason_required', 'A reason is required.');
  }
  if (reason.length > 500) {
    throw problem(422, 'member.employer_reason_too_long', 'The reason is too long.');
  }
  if (HIDDEN.test(reason)) throw valueInvalid();
  return reason;
}

const decisionRoute =
  (decision: Decision) =>
  async (context: RouteContext): Promise<void> => {
    const access = requireContext(context);
    const id = employerId(context);
    const keys = decision === 'reject' ? ['row_version', 'reason'] : ['row_version'];
    const body = objectBody(await readBody(context.req), keys);
    const version = versionField(body);
    requireMutation(access, decision === 'withdraw' ? MANAGE : APPROVE);
    sendIdempotent(context, body, () => {
      const reason = decision === 'reject' ? reasonOf(body) : null;
      const employer = employerOf(access, id);
      requireCurrent(employer, version);
      if (!waits(employer)) {
        throw problem(409, 'member.employer_not_pending', 'Nothing is waiting.');
      }
      const mine = employer.proposedBy === access.claims.userId;
      const second = makerCheckerRequired(
        context.state,
        access.organisation.id,
        'require_maker_checker_for_employers',
      );
      if (decision === 'withdraw' ? !mine : mine && second) {
        const code = mine ? 'member.employer_self_decision' : 'member.employer_not_proposer';
        audit(access, employer, decision, code);
        throw problem(403, code, 'The proposal is not yours to decide this way.');
      }
      Object.assign(employer, {
        ...decided(employer, decision),
        decidedBy: access.claims.userId,
        decidedAt: new Date().toISOString(),
        decisionReason: reason,
        proposalWithdrawn: decision === 'withdraw',
        rowVersion: employer.rowVersion + 1,
      });
      audit(access, employer, decision);
      return wire(employer);
    });
  };

export const employerRoutes: Route[] = [
  route('GET', PATH, listEmployers),
  route('POST', PATH, registerEmployer),
  route('GET', `${PATH}/capture-options`, captureOptions),
  route('GET', `${PATH}/:employer_id`, getEmployer),
  route('PUT', `${PATH}/:employer_id`, changeEmployer),
  route('POST', `${PATH}/:employer_id/deactivate`, statusRoute('deactivate', 'ACTIVE', 'INACTIVE')),
  route('POST', `${PATH}/:employer_id/reactivate`, statusRoute('reactivate', 'INACTIVE', 'ACTIVE')),
  route('POST', `${PATH}/:employer_id/approve`, decisionRoute('approve')),
  route('POST', `${PATH}/:employer_id/reject`, decisionRoute('reject')),
  route('POST', `${PATH}/:employer_id/withdraw`, decisionRoute('withdraw')),
];
