import { randomUUID } from 'node:crypto';
import {
  PLATFORM_ORGANISATION_ID,
  requireAuthority,
  requireContext,
  requirePermission,
  requirePlatformContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { recordAuditEvent } from '../audit-log.mts';
import {
  instantKey,
  objectBody,
  pageOf,
  problem,
  readBody,
  reasonField,
  sendJson,
  stringField,
  tenantListOrder,
  UUID,
} from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeBranch, FakeOrganisation, FakeUser, RunState } from '../state.mts';
import {
  BRANCH_DRAFT_KEYS,
  branchDetailWire,
  draftBranchFields,
  hasAmended,
  moveBranch,
  withdrawing,
} from './branches.mts';
import { activationRemark, approveMembership } from './memberships.mts';
import type { Member } from './memberships.mts';
import { branchPage, institutionUserPage, userSummaryWire } from './tenant-reads.mts';

function platformAccess(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requirePlatformContext(access);
  return access;
}

/** Any organisation, the platform's own included: `/tenants/{PLATFORM}/users` lists its members. */
function findTenant(context: RouteContext): FakeOrganisation {
  const tenant = context.state.organisations.find(
    (candidate) => candidate.id === context.params.tenant_id,
  );
  if (!tenant) throw problem(404, 'resource_not_found', 'Tenant not found.');
  return tenant;
}

function findUser(state: RunState, userId: string): FakeUser {
  const user = state.users.find((candidate) => candidate.id === userId);
  if (!user) throw problem(404, 'resource_not_found', 'User not found.');
  return user;
}

/** `GlobalUserQueryService.getUser`: an unknown account, after the permission check. */
const userAccountNotFound = () => problem(404, 'resource_not_found', 'User account was not found.');

/** The account's creation time (BG-10): the fake seeds none, so its earliest membership stands in. */
function accountCreatedAt(state: RunState, user: FakeUser): string {
  return (
    user.createdAt ??
    state.memberships
      .filter((row) => row.userId === user.id)
      .map((row) => row.createdAt)
      .sort((a, b) => instantKey(a).localeCompare(instantKey(b)))[0] ??
    '2026-01-01T00:00:00Z'
  );
}

/** `GlobalUserSummaryResponse`: `membership_count` is every membership, in any organisation and
 * status. */
function globalUserSummary(state: RunState, user: FakeUser) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    display_name: user.displayName,
    user_status: user.status,
    created_at: accountCreatedAt(state, user),
    membership_count: state.memberships.filter((row) => row.userId === user.id).length,
  };
}

/** `GlobalUserQueries.MAX_MEMBERSHIPS`. */
const MAX_MEMBERSHIPS = 100;

/** `GlobalUserDetailResponse`: the summary, the account's memberships joined to their organisation
 * (newest first, at most 100; `membership_count` stays the full count) and the platform-only phone
 * and last sign-in, both always sent. */
function globalUserDetail(state: RunState, user: FakeUser) {
  const memberships = state.memberships
    .filter((row) => row.userId === user.id)
    .flatMap((row) => {
      const organisation = state.organisations.find(
        (candidate) => candidate.id === row.organisationId,
      );
      return organisation ? [{ row, organisation }] : [];
    })
    .sort(
      (a, b) =>
        instantKey(b.row.createdAt).localeCompare(instantKey(a.row.createdAt)) ||
        b.row.id.localeCompare(a.row.id),
    )
    .slice(0, MAX_MEMBERSHIPS);
  return {
    ...globalUserSummary(state, user),
    memberships: memberships.map(({ row, organisation }) => ({
      membership_id: row.id,
      organisation_id: organisation.id,
      tenant_code: organisation.code,
      organisation_name: organisation.displayName,
      membership_status: row.status,
      membership_type: row.type,
      created_at: row.createdAt,
    })),
    phone_e164: user.phoneE164 ?? null,
    last_login_at: user.lastLoginAt ?? null,
  };
}

const GLOBAL_USER_SORTS: Record<string, (user: FakeUserRow) => string> = {
  createdAt: (user) => instantKey(user.createdAt),
  username: (user) => user.username,
  displayName: (user) => user.displayName,
  email: (user) => user.email,
  userStatus: (user) => user.status,
};

interface FakeUserRow extends FakeUser {
  createdAt: string;
}

/** `likeIgnoreCase("%text%")`: the platform passes the text through, so a `%` or `_` in it is a
 * wildcard, and a backslash escapes the next character, as in PostgreSQL. */
function containsLike(value: string, text: string): boolean {
  const literal = (char: string) => char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let source = '';
  for (let at = 0; at < text.length; at += 1) {
    const char = text.charAt(at);
    if (char === '\\' && at + 1 < text.length) {
      at += 1;
      source += literal(text.charAt(at));
    } else if (char === '%') source += '.*';
    else if (char === '_') source += '.';
    else source += literal(char);
  }
  return new RegExp(`^.*${source}.*$`, 'is').test(value);
}

const PROFILE_KEYS = ['display_name', 'phone_e164'];
const PHONE_E164 = /^\+[1-9]\d{1,14}$/;
const TERMINAL_USER_STATUSES = ['DEACTIVATED', 'ARCHIVED'];

/** `UpdateUserProfileRequest`'s decode and bean validation, while the argument resolves (before the
 * route's gate): the name 2–100 characters as sent (untrimmed), the phone E.164, else 400
 * `validation_failed`; `null` reads as absent. */
function profileEdit(body: Record<string, unknown>) {
  const displayName = stringField(body, 'display_name', { required: false });
  const phone = stringField(body, 'phone_e164', { required: false });
  const violations = [
    ...(displayName !== null && (displayName.length < 2 || displayName.length > 100)
      ? [{ field: 'display_name', code: 'Size', message: 'size must be between 2 and 100' }]
      : []),
    ...(phone !== null && !PHONE_E164.test(phone)
      ? [{ field: 'phone_e164', code: 'Pattern', message: 'Phone must be in E.164 format.' }]
      : []),
  ];
  if (violations.length > 0) {
    throw problem(400, 'validation_failed', 'Validation failed.', violations);
  }
  return { displayName, phone };
}

const invalidOperation = () =>
  problem(422, 'invalid_operation', 'The request cannot be processed in its current state.');

const tenantNotFound = () => problem(404, 'resource_not_found', 'Tenant not found.');

/** A mutation's institution: the platform organisation is never a tenant to act on (404). */
function findInstitution(context: RouteContext): FakeOrganisation {
  const tenant = findTenant(context);
  if (tenant.id === PLATFORM_ORGANISATION_ID) throw tenantNotFound();
  return tenant;
}

/** `requireOrganisationAllowsBranch`: a draft, a submission and a return need an ACTIVE or
 * PROVISIONING institution, else a plain 409. */
function requireBranchesAllowed(tenant: FakeOrganisation): void {
  if (tenant.status !== 'ACTIVE' && tenant.status !== 'PROVISIONING') {
    throw problem(409, 'conflict', 'The organisation must be ACTIVE or PROVISIONING.');
  }
}

const checkerClosed = () =>
  problem(
    409,
    'lifecycle.platform_checker_closed',
    'The tenant already has its own active members or branches, so its own approvers must approve this.',
  );

/**
 * ADR 0028's two windows: the platform checker acts only while the tenant has no ACTIVE membership,
 * or no ACTIVE branch, that the system did not make (`hasActiveMembershipBeyondBootstrap`,
 * `hasActiveBranchBeyondBootstrap`). The fake's "absent maker" is the system, as everywhere.
 */
function requireMemberWindow(state: RunState, tenantId: string): void {
  if (
    state.memberships.some(
      (row) => row.organisationId === tenantId && row.status === 'ACTIVE' && row.invitedBy,
    )
  ) {
    throw checkerClosed();
  }
}

function requireBranchWindow(state: RunState, tenantId: string): void {
  if (
    state.branches.some(
      (row) => row.organisationId === tenantId && row.status === 'ACTIVE' && row.draftedBy,
    )
  ) {
    throw checkerClosed();
  }
}

/** ReturnBranchRequest: a required body and reason of 3–500 characters. */
async function requiredReason(context: RouteContext) {
  const body = objectBody(await readBody(context.req), ['reason']);
  return { body, reason: reasonField(body, true)?.trim() ?? null };
}

/** A branch of the path tenant, or 404 (after the permission check, so it reveals nothing). */
function institutionBranch(context: RouteContext, tenant: FakeOrganisation): FakeBranch {
  const found = context.state.branches.find(
    (candidate) =>
      candidate.id === context.params.branch_id && candidate.organisationId === tenant.id,
  );
  if (!found) throw problem(404, 'resource_not_found', 'Branch not found.');
  return found;
}

/** Contract §D: every account body is required (`{}` minimum for reactivate); the account status
 * lives on the user, so a change shows in every institution. */
function accountTransition(
  path: 'suspend' | 'reactivate' | 'deactivate',
  permission: string,
  from: string,
  to: string,
  reasonRequired: boolean,
): Route {
  return route('POST', `/api/v1/platform/users/:user_id/${path}`, async (context) => {
    const access = platformAccess(context);
    requirePermission(access, permission);
    // BG-35 (UserProvisioningService): your own account, after the permission and before the
    // lookup. Reactivating your own stays allowed.
    if (path !== 'reactivate' && context.params.user_id === access.claims.userId) {
      throw problem(
        403,
        'lifecycle.self_account_change',
        'A user cannot suspend or deactivate their own account.',
      );
    }
    const user = findUser(context.state, context.params.user_id ?? '');
    const body = objectBody(await readBody(context.req), ['reason']);
    const reason = reasonField(body, reasonRequired);
    if (!reasonRequired && reason !== null && reason.length > 500) {
      throw problem(400, 'validation_failed', 'Validation failed.', [
        { field: 'reason', code: 'Size', message: 'size must be between 0 and 500' },
      ]);
    }
    sendIdempotent(context, body, () => {
      if (user.status !== from) throw problem(409, 'conflict', `The account must be ${from}.`);
      user.status = to;
      // The account's own lifecycle rows are written in the PLATFORM organisation's log, keyed by
      // the account (ADR 0031; BG-06 makes them readable on the platform Audit page).
      const actions =
        path === 'suspend'
          ? ['user_account.suspend']
          : path === 'reactivate'
            ? ['user_account.reactivate']
            : ['user_account.start_deactivation', 'user_account.complete_deactivation'];
      for (const action of actions) {
        recordAuditEvent(context.state, access, {
          entityType: 'USER_ACCOUNT',
          entityId: user.id,
          action,
          reason,
          organisationId: access.organisation.id,
          branchId: null,
        });
      }
      if (path === 'deactivate') {
        // Contract §G: deactivation revokes every ACTIVE role assignment of the account, in every
        // organisation and at either scope, with one `user.deactivation_assignment_revoked` row per
        // assignment. The contract names neither the log nor the actor of these rows. The fake
        // writes each in the assignment's own organisation (BG-06's rule for a platform action on
        // a tenant; BG-06 puts the account's own lifecycle rows under PLATFORM), with the calling
        // operator as the actor. Suspend and reactivate leave the assignments, and so do branch
        // assignments and memberships.
        for (const assignment of context.state.roleAssignments) {
          if (assignment.userId !== user.id || assignment.status !== 'ACTIVE') continue;
          assignment.status = 'REVOKED';
          recordAuditEvent(context.state, access, {
            entityType: 'USER_ROLE_ASSIGNMENT',
            entityId: assignment.id,
            action: 'user.deactivation_assignment_revoked',
            reason,
            organisationId: assignment.organisationId,
          });
        }
      }
      return { user_id: user.id, status: to };
    });
  });
}

export const platformRecordRoutes: Route[] = [
  route('GET', '/api/v1/platform/tenants/:tenant_id/branches', (context) => {
    const access = platformAccess(context);
    requirePermission(access, 'branch.view');
    sendJson(context.res, 200, branchPage(access, findTenant(context).id, context.query));
  }),

  route('GET', '/api/v1/platform/tenants/:tenant_id/branches/:branch_id', (context) => {
    const access = platformAccess(context);
    requirePermission(access, 'branch.view');
    const tenant = findTenant(context);
    const found = context.state.branches.find(
      (candidate) =>
        candidate.id === context.params.branch_id && candidate.organisationId === tenant.id,
    );
    if (!found) throw problem(404, 'resource_not_found', 'Branch not found.');
    sendJson(context.res, 200, branchDetailWire(access, found));
  }),

  route('POST', '/api/v1/platform/tenants/:tenant_id/branches', async (context) => {
    const access = platformAccess(context);
    requirePermission(access, 'branch.create');
    const tenant = findInstitution(context);
    const body = objectBody(await readBody(context.req), BRANCH_DRAFT_KEYS);
    const draft = draftBranchFields(body);
    sendIdempotent(
      context,
      body,
      () => {
        // BG-18 (platform #153): the platform's own `branch.create` and `branch.view` are all it
        // takes, with no membership inside the tenant. Inside the producer, so a refusal stores
        // nothing and a retry re-executes.
        requireBranchesAllowed(tenant);
        const { branches } = context.state;
        if (branches.some((row) => row.organisationId === tenant.id && row.code === draft.code)) {
          throw problem(409, 'conflict', 'A branch with this code already exists.');
        }
        if (
          draft.parentId !== null &&
          !branches.some((row) => row.id === draft.parentId && row.organisationId === tenant.id)
        ) {
          throw problem(404, 'resource_not_found', 'Parent branch not found.');
        }
        const now = new Date().toISOString();
        const created: FakeBranch = {
          id: randomUUID(),
          organisationId: tenant.id,
          code: draft.code,
          name: draft.name,
          type: draft.type,
          status: 'DRAFT',
          timezone: draft.timezone,
          address: draft.address,
          parentBranchId: draft.parentId,
          statusReason: null,
          createdAt: now,
          updatedAt: now,
          draftedBy: access.claims.userId,
        };
        branches.push(created);
        // Written to the tenant's own log (BG-06: unreadable from the platform context), with the
        // calling operator as the actor and branch, as the tenant route does.
        recordAuditEvent(context.state, access, {
          entityType: 'BRANCH',
          entityId: created.id,
          action: 'branch.create_draft',
          reason: null,
          organisationId: tenant.id,
        });
        return { branch_id: created.id, status: 'DRAFT' };
      },
      201,
    );
  }),

  // ADR 0028 (BG-02): the platform checker of a tenant's first members.
  route(
    'POST',
    '/api/v1/platform/tenants/:tenant_id/memberships/:membership_id/activate',
    async (context) => {
      const access = platformAccess(context);
      requirePermission(access, 'user.approve');
      // PermissionGuard.requirePlatformChecker: the platform organisation is never a tenant.
      if (context.params.tenant_id === PLATFORM_ORGANISATION_ID) throw tenantNotFound();
      const request = await activationRemark(context);
      const tenantId = context.params.tenant_id ?? '';
      const membership = context.state.memberships.find(
        (row) => row.id === context.params.membership_id && row.organisationId === tenantId,
      );
      const user = membership && context.state.users.find((row) => row.id === membership.userId);
      const target: Member | null = membership && user ? { membership, user } : null;
      approveMembership(context, access, target, request, {
        organisationId: tenantId,
        // requirePlatformCheckerOpen: an ACTIVE tenant (else a plain 409), then the window.
        requireOpen: () => {
          const tenant = context.state.organisations.find((row) => row.id === tenantId);
          if (tenant?.status !== 'ACTIVE') {
            throw problem(
              409,
              'conflict',
              'The request conflicts with the current resource state.',
            );
          }
          requireMemberWindow(context.state, tenantId);
        },
      });
    },
  ),

  // ADR 0028 (BG-02): submit, activate and return a tenant's first branches. Each answers with the
  // branch detail and writes the FSM's row and the checker's own, in the tenant's log.
  route(
    'POST',
    '/api/v1/platform/tenants/:tenant_id/branches/:branch_id/submit',
    async (context) => {
      const access = platformAccess(context);
      requirePermission(access, 'branch.create');
      const tenant = findInstitution(context);
      const branch = institutionBranch(context, tenant);
      const { body, remark: reason } = await activationRemark(context);
      sendIdempotent(context, body, () => {
        requireBranchesAllowed(tenant);
        requireBranchWindow(context.state, tenant.id);
        // submitForApproval re-checks the draft's code before the transition (`branchCodeExists`,
        // excluding itself): a plain 409. ponytail: `uq_branch_organisation_code` keeps a real
        // tenant from ever holding a duplicate; only a seeded one reaches this.
        if (
          context.state.branches.some(
            (row) =>
              row.organisationId === tenant.id && row.code === branch.code && row.id !== branch.id,
          )
        ) {
          throw problem(409, 'conflict', 'The request conflicts with the current resource state.');
        }
        if (branch.status !== 'DRAFT') throw problem(409, 'conflict', 'The branch must be DRAFT.');
        moveBranch(access, branch, {
          path: 'submit',
          to: 'PENDING_APPROVAL',
          action: 'branch.submit',
          reason,
          branchId: branch.id,
        });
        recordAuditEvent(context.state, access, {
          entityType: 'BRANCH',
          entityId: branch.id,
          action: 'branch.submit_as_platform_checker',
          reason: null,
          organisationId: tenant.id,
          branchId: branch.id,
          metadata: { checkerScope: 'PLATFORM' },
        });
        return branchDetailWire(access, branch);
      });
    },
  ),

  route(
    'POST',
    '/api/v1/platform/tenants/:tenant_id/branches/:branch_id/activate',
    async (context) => {
      const access = platformAccess(context);
      requirePermission(access, 'branch.approve');
      const tenant = findInstitution(context);
      const branch = institutionBranch(context, tenant);
      const { body, remark: reason } = await activationRemark(context);
      sendIdempotent(context, body, () => {
        // The order: the window, the maker-checker rule (its creator or latest submitter, then
        // anyone who amended it, never relaxed), the tenant's state, then the branch's.
        requireBranchWindow(context.state, tenant.id);
        if (withdrawing(access, branch)) {
          throw problem(
            403,
            'lifecycle.approver_is_branch_maker',
            "The approver cannot be the branch's creator or submitter.",
          );
        }
        if (hasAmended(access, branch)) {
          throw problem(
            403,
            'lifecycle.approver_is_branch_modifier',
            'The approver cannot be someone who amended the branch.',
          );
        }
        if (tenant.status !== 'ACTIVE') {
          throw problem(409, 'conflict', 'The organisation must be ACTIVE.');
        }
        if (branch.status !== 'PENDING_APPROVAL') {
          throw problem(409, 'conflict', 'The branch must be PENDING_APPROVAL.');
        }
        moveBranch(access, branch, {
          path: 'activate',
          to: 'ACTIVE',
          action: 'branch.activate',
          reason,
          branchId: branch.id,
        });
        recordAuditEvent(context.state, access, {
          entityType: 'BRANCH',
          entityId: branch.id,
          action: 'branch.activate_as_platform_checker',
          reason: null,
          organisationId: tenant.id,
          branchId: branch.id,
          metadata: { checkerScope: 'PLATFORM' },
        });
        return branchDetailWire(access, branch);
      });
    },
  ),

  route(
    'POST',
    '/api/v1/platform/tenants/:tenant_id/branches/:branch_id/return',
    async (context) => {
      const access = platformAccess(context);
      // returnForChanges classifies first: its creator or latest submitter withdraws
      // (`branch.create`), anyone else returns it as the checker (`branch.approve`). A branch
      // outside the tenant has no maker, so it classifies as a return.
      const candidate = context.state.branches.find(
        (row) =>
          row.id === context.params.branch_id && row.organisationId === context.params.tenant_id,
      );
      const withdrawal = candidate !== undefined && withdrawing(access, candidate);
      requirePermission(access, withdrawal ? 'branch.create' : 'branch.approve');
      const tenant = findInstitution(context);
      const branch = institutionBranch(context, tenant);
      const { body, reason } = await requiredReason(context);
      sendIdempotent(context, body, () => {
        // Only a checker's return is bounded: taking back one's own request grants nothing.
        if (!withdrawal) requireBranchWindow(context.state, tenant.id);
        requireBranchesAllowed(tenant);
        if (branch.status !== 'PENDING_APPROVAL') {
          throw problem(409, 'conflict', 'The branch must be PENDING_APPROVAL.');
        }
        moveBranch(access, branch, {
          path: 'return',
          to: 'DRAFT',
          action: 'branch.return_for_changes',
          reason,
          branchId: branch.id,
        });
        // A withdrawal never carries the checker marker, even on the platform route.
        recordAuditEvent(context.state, access, {
          entityType: 'BRANCH',
          entityId: branch.id,
          action: withdrawal ? 'branch.withdraw' : 'branch.return_for_changes_as_platform_checker',
          reason,
          organisationId: tenant.id,
          branchId: branch.id,
          ...(!withdrawal && { metadata: { checkerScope: 'PLATFORM' } }),
        });
        return branchDetailWire(access, branch);
      });
    },
  ),

  route('GET', '/api/v1/platform/tenants/:tenant_id/users', (context) => {
    const access = platformAccess(context);
    requirePermission(access, 'user.view');
    sendJson(context.res, 200, institutionUserPage(access, findTenant(context).id, context.query));
  }),

  route('GET', '/api/v1/platform/tenants/:tenant_id/users/:user_id', (context) => {
    const access = platformAccess(context);
    requirePermission(access, 'user.view');
    const tenant = findTenant(context);
    const membership = context.state.memberships.find(
      (row) => row.userId === context.params.user_id && row.organisationId === tenant.id,
    );
    const user = context.state.users.find((row) => row.id === context.params.user_id);
    if (!membership || !user) throw problem(404, 'resource_not_found', 'User not found.');
    sendJson(context.res, 200, userSummaryWire(access, user, membership));
  }),

  // BG-10 (PlatformUserDirectoryController, platform #160): every account across all institutions.
  // `user.view` in the platform organisation first, then the page, then the sort (`requireValidSort`;
  // a `sort_dir` applies only with a `sort_by`, and the default is newest first). `organisation_id`
  // narrows to accounts with a membership there, in any status.
  route('GET', '/api/v1/platform/users', (context) => {
    const access = platformAccess(context);
    const { query, state } = context;
    // `organisation_id: UUID?` binds while the arguments resolve, before the permission gate
    // (`ApiExceptionHandler.typeMismatch`): a malformed one is a 400 for any caller, naming the
    // field and never the value.
    const organisationId = query.get('organisation_id');
    if (organisationId !== null && !UUID.test(organisationId)) {
      throw problem(400, 'invalid_parameter', 'One or more request parameters are invalid.', [
        {
          field: 'organisation_id',
          code: 'invalid_parameter',
          message: 'Invalid parameter value.',
        },
      ]);
    }
    requirePermission(access, 'user.view');
    const q = query.get('q');
    const userStatus = query.get('user_status');
    const order = tenantListOrder<FakeUserRow>(query, GLOBAL_USER_SORTS, 'createdAt');
    const rows = state.users
      .map((user): FakeUserRow => ({ ...user, createdAt: accountCreatedAt(state, user) }))
      .filter(
        (user) =>
          (userStatus === null || user.status === userStatus) &&
          (organisationId === null ||
            state.memberships.some(
              (row) =>
                row.userId === user.id && row.organisationId === organisationId.toLowerCase(),
            )) &&
          (q === null ||
            [user.username, user.email, user.displayName].some((value) => containsLike(value, q))),
      )
      .sort(order);
    sendJson(
      context.res,
      200,
      pageOf(
        rows.map((user) => globalUserSummary(state, user)),
        query,
      ),
    );
  }),

  route('GET', '/api/v1/platform/users/:user_id', (context) => {
    const access = platformAccess(context);
    requirePermission(access, 'user.view');
    const user = context.state.users.find((row) => row.id === context.params.user_id);
    if (!user) throw userAccountNotFound();
    sendJson(context.res, 200, globalUserDetail(context.state, user));
  }),

  // BG-17 (PlatformUserProfileController, platform #161): the body decodes and validates first, then
  // the route's `user.update` gate (naming nothing), then the service's `user.update` and `user.view`
  // in the platform organisation (403 naming the code). Inside `produce`: no field, or a name that is
  // under 2 characters once trimmed, is 422, an unknown account 404, and a DEACTIVATED or ARCHIVED
  // one 422. `null` is absent, so a phone is replaced and never cleared. No self rule. Answers the
  // detail. The platform audits it as `user.update` in its own log (changed field names only), which
  // the platform Audit page reads (BG-06).
  route('PATCH', '/api/v1/platform/users/:user_id', async (context) => {
    const access = platformAccess(context);
    const raw = await readBody(context.req);
    if (raw === undefined) throw problem(400, 'invalid_json', 'Malformed request body.');
    const body = objectBody(raw, PROFILE_KEYS);
    const edit = profileEdit(body);
    requireAuthority(access, ['user.update']);
    requirePermission(access, 'user.update');
    sendIdempotent(context, body, () => {
      const changed = [
        ...(edit.displayName === null ? [] : ['display_name']),
        ...(edit.phone === null ? [] : ['phone_e164']),
      ];
      if (changed.length === 0) throw invalidOperation();
      const displayName = edit.displayName?.trim() ?? null;
      if (displayName !== null && (displayName.length < 2 || displayName.length > 100)) {
        throw invalidOperation();
      }
      const user = context.state.users.find((row) => row.id === context.params.user_id);
      if (!user) throw userAccountNotFound();
      if (TERMINAL_USER_STATUSES.includes(user.status)) throw invalidOperation();
      if (displayName !== null) user.displayName = displayName;
      if (edit.phone !== null) user.phoneE164 = edit.phone;
      // The platform audits the profile edit as `user.update` in its own log, naming the changed
      // fields only (BG-17, BG-06).
      recordAuditEvent(context.state, access, {
        entityType: 'USER',
        entityId: user.id,
        action: 'user.update',
        reason: null,
        organisationId: access.organisation.id,
        branchId: null,
        metadata: { changedFields: changed.join(',') },
      });
      return globalUserDetail(context.state, user);
    });
  }),

  accountTransition('suspend', 'user.suspend', 'ACTIVE', 'SUSPENDED', true),
  accountTransition('reactivate', 'user.activate', 'SUSPENDED', 'ACTIVE', false),
  accountTransition('deactivate', 'user.deactivate', 'ACTIVE', 'DEACTIVATED', true),
];
