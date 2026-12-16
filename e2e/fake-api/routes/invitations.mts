import { randomUUID } from 'node:crypto';
import { requireContext, requirePermission, requireTenantContext } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { recordAuditEvent } from '../audit-log.mts';
import { viewsRequiredBy } from '../catalogue.mts';
import { UUID, objectBody, problem, readBody, stringField } from '../http.mts';
import type { Violation } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route } from '../router.mts';
import type { FakeMembership, FakeUser, RunState } from '../state.mts';

/** Contract §D: InviteUser. */
const INVITE_KEYS = [
  'email',
  'username',
  'display_name',
  'phone_e164',
  'membership_type',
  'primary_branch_id',
  'branch_assignments',
  'role_assignments',
  'send_keycloak_invite',
  'send_application_invite',
];
const MEMBERSHIP_TYPES = ['STAFF', 'ADMIN', 'AUDITOR', 'SYSTEM'];
const ASSIGNMENT_TYPES = ['HOME', 'OPERATE', 'APPROVE', 'VIEW'];
const SCOPE_TYPES = ['TENANT', 'BRANCH'];
const USERNAME = /^[a-zA-Z0-9._-]{3,50}$/;
const E164 = /^\+[1-9]\d{1,14}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const invalidJson = () => problem(400, 'invalid_json', 'Malformed request body.');
// BG-07 (UserProvisioningValidation, InviteeResolution): each rule answers its own status, and the
// detail is the only thing that tells two of the same status apart.
/** A service-level 400: no `violations`. */
const malformed = (detail: string) => problem(400, 'validation_failed', detail);
const unusableRole = () =>
  problem(
    422,
    'invalid_operation',
    'A role in the request was not found or is not active in the organisation.',
  );
const unusableBranch = () =>
  problem(
    422,
    'invalid_operation',
    'A branch in the request was not found or is not active in the organisation.',
  );
const conflict = (detail: string) => problem(409, 'conflict', detail);
const NEED_A_BRANCH = ['STAFF', 'ADMIN'];

interface BranchAssignmentInput {
  branchId: string;
  type: string;
}

interface RoleAssignmentInput {
  roleId: string;
  scopeType: string;
  branchId: string | null;
}

interface Invitation {
  email: string;
  username: string;
  displayName: string;
  membershipType: string;
  primaryBranchId: string | null;
  branches: BranchAssignmentInput[];
  roles: RoleAssignmentInput[];
}

/** A UUID field as the backend binds it: absent or `null` only where nullable, else invalid_json. */
function uuidField(body: Record<string, unknown>, key: string, nullable: boolean): string | null {
  const value = body[key];
  if ((value === undefined || value === null) && nullable) return null;
  if (typeof value !== 'string' || !UUID.test(value)) throw invalidJson();
  return value.toLowerCase();
}

/** A list of exact-key objects; nested element fields are non-null (contract §B), so a missing or
 * mistyped one is invalid_json. An absent or null list is `[]` (contract §D: "Missing = absent or
 * null"; the lists are `[]` if missing). */
function listField(body: Record<string, unknown>, key: string, keys: readonly string[]) {
  const value = body[key];
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw invalidJson();
  return value.map((item) => objectBody(item, keys));
}

/** `send_keycloak_invite` and `send_application_invite`: absent takes the default; `null` or a
 * non-boolean doesn't bind (contract §D: "don't send null"). */
function flagField(body: Record<string, unknown>, key: string): void {
  const value = body[key];
  if (value !== undefined && typeof value !== 'boolean') throw invalidJson();
}

/** Binding (400 invalid_json), then bean validation (400 validation_failed), as InviteUserRequest. */
function readInvitation(body: Record<string, unknown>): Invitation {
  const email = stringField(body, 'email', { required: true }) ?? '';
  const username = stringField(body, 'username', { required: true }) ?? '';
  const displayName = stringField(body, 'display_name', { required: true }) ?? '';
  const phone = stringField(body, 'phone_e164', { required: false });
  const membershipType = stringField(body, 'membership_type', { required: true }) ?? '';
  if (!MEMBERSHIP_TYPES.includes(membershipType)) throw invalidJson();
  const primaryBranchId = uuidField(body, 'primary_branch_id', true);
  const branches = listField(body, 'branch_assignments', ['branch_id', 'assignment_type']).map(
    (item) => {
      const type = stringField(item, 'assignment_type', { required: true }) ?? '';
      if (!ASSIGNMENT_TYPES.includes(type)) throw invalidJson();
      return { branchId: uuidField(item, 'branch_id', false) ?? '', type };
    },
  );
  const roles = listField(body, 'role_assignments', ['role_id', 'scope_type', 'branch_id']).map(
    (item) => {
      const scopeType = stringField(item, 'scope_type', { required: true }) ?? '';
      if (!SCOPE_TYPES.includes(scopeType)) throw invalidJson();
      return {
        roleId: uuidField(item, 'role_id', false) ?? '',
        scopeType,
        branchId: uuidField(item, 'branch_id', true),
      };
    },
  );
  flagField(body, 'send_keycloak_invite');
  flagField(body, 'send_application_invite');

  const violations: Violation[] = [];
  const check = (valid: boolean, field: string, rule: string, message: string) => {
    if (!valid) violations.push({ field, code: rule, message });
  };
  check(EMAIL.test(email), 'email', 'Email', 'must be a well-formed email address');
  check(USERNAME.test(username), 'username', 'Pattern', 'must match "^[a-zA-Z0-9._-]{3,50}$"');
  check(
    displayName.trim().length >= 2 && displayName.length <= 100,
    'display_name',
    'Size',
    'size must be between 2 and 100',
  );
  check(phone === null || E164.test(phone), 'phone_e164', 'Pattern', 'must be E.164');
  // @BranchScopeRequiresBranch on each role row, attributed to its branch_id.
  roles.forEach((row, index) => {
    check(
      row.scopeType !== 'BRANCH' || row.branchId !== null,
      `role_assignments[${index}].branch_id`,
      'BranchScopeRequiresBranch',
      'A branch is required when the scope type is BRANCH.',
    );
  });
  if (violations.length > 0) {
    throw problem(400, 'validation_failed', 'Validation failed.', violations);
  }
  return { email, username, displayName, membershipType, primaryBranchId, branches, roles };
}

/** `user.assign_branch`, and the `branch_assignment.view` it implies (ADR 0030), at each invited
 * branch (contract §E.3 "B"): a TENANT grant, or a BRANCH grant while that branch is the selected one
 * (§E.4). The 403 names the first missing code, as `requirePermission` does. */
function requireAssignAt(access: AccessContext, branchIds: readonly string[]): void {
  for (const branchId of branchIds) {
    const missing = ['user.assign_branch', ...viewsRequiredBy('user.assign_branch')].find(
      (code) =>
        !access.tenantPermissions.has(code) &&
        !(access.claims.branchId === branchId && access.permissions.has(code)),
    );
    if (missing !== undefined) throw problem(403, 'forbidden', `Missing permission: ${missing}.`);
  }
}

const sameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Mirrors UserProvisioningService's invite rules in its order (BG-07; contract §D, §E.3, §F):
 * every branch (primary, then assigned) ACTIVE, else 422; every role ACTIVE here, else 422, and
 * TENANT scope without a branch, else 422 (a BRANCH row's branch only has to be ACTIVE: it needn't
 * be one of the assigned ones); STAFF and ADMIN need a branch, and everyone a role, else 400; no
 * membership of the email in this organisation but a REVOKED one, which is re-invited
 * (InviteeResolution, BG-28), else 409; a username taken by another email, 409. Runs inside
 * `produce`, so a refusal stores nothing. The organisation is ACTIVE: `requireContext` saw to it.
 * Returns the REVOKED membership the invitation re-invites, if any.
 */
function checkInviteRules(
  state: RunState,
  organisationId: string,
  input: Invitation,
  existing: FakeUser | undefined,
): FakeMembership | undefined {
  const activeBranch = (id: string) =>
    state.branches.some(
      (branch) =>
        branch.id === id && branch.organisationId === organisationId && branch.status === 'ACTIVE',
    );
  const activeRole = (id: string) =>
    state.roles.some(
      (role) =>
        role.id === id && role.organisationId === organisationId && role.status === 'ACTIVE',
    );
  if (input.primaryBranchId !== null && !activeBranch(input.primaryBranchId)) {
    throw unusableBranch();
  }
  if (input.branches.some((row) => !activeBranch(row.branchId))) throw unusableBranch();
  for (const row of input.roles) {
    if (!activeRole(row.roleId)) throw unusableRole();
    if (row.scopeType === 'TENANT' && row.branchId !== null) {
      throw problem(
        422,
        'invalid_operation',
        'The request cannot be processed in its current state.',
      );
    }
    // BRANCH rows carry a branch (readInvitation's 400 saw to it).
    if (row.branchId !== null && !activeBranch(row.branchId)) throw unusableBranch();
  }
  if (NEED_A_BRANCH.includes(input.membershipType) && input.branches.length === 0) {
    throw malformed('At least one branch assignment is required.');
  }
  if (input.roles.length === 0) throw malformed('At least one role assignment is required.');
  const held =
    existing &&
    state.memberships.find(
      (membership) =>
        membership.userId === existing.id && membership.organisationId === organisationId,
    );
  if (held && held.status !== 'REVOKED') {
    throw conflict('This user already has a membership in the selected organisation.');
  }
  if (!existing && state.users.some((user) => sameText(user.username, input.username))) {
    throw conflict('That username is already in use.');
  }
  return held;
}

/**
 * The invitation (contract §E.3): an email that already has an account anywhere reuses it (case
 * aside), and the entered name, username and phone are then ignored; otherwise a DRAFT user with no
 * identity link. The membership waits for approval, the assignments are ACTIVE, and `user.invite`
 * is audited on the USER.
 *
 * A REVOKED membership of the email is re-invited instead (ADR 0037, BG-28): the same membership,
 * back to PENDING_APPROVAL, takes the request's type and primary branch, and the caller becomes
 * its maker (`created_by`); `created_at` stays. The platform also clears the membership's dates and
 * status reason and deletes its direct permission overrides, none of which the fake keeps, and
 * its first life's dispatch no longer counts. The first life's assignments stay revoked, and fresh
 * ones come from the request. The one audit row
 * is the transition's, `membership.reinvite` on the MEMBERSHIP, and no `user.invite`.
 */
function invite(state: RunState, access: AccessContext, input: Invitation) {
  const organisationId = access.organisation.id;
  const existing = state.users.find((user) => sameText(user.email, input.email));
  const revoked = checkInviteRules(state, organisationId, input, existing);

  const now = new Date().toISOString();
  let user: FakeUser;
  if (existing) {
    user = existing;
  } else {
    user = {
      id: randomUUID(),
      username: input.username,
      email: input.email,
      displayName: input.displayName.trim(),
      status: 'DRAFT',
      keycloakSubject: `e2e-${input.username}`,
      // A new account has no identity link: its approval queues provisioning (a 202).
      identityLinked: false,
    };
    state.users.push(user);
  }
  let membership: FakeMembership;
  if (revoked) {
    membership = revoked;
    Object.assign(membership, {
      status: 'PENDING_APPROVAL',
      type: input.membershipType,
      primaryBranchId: input.primaryBranchId,
      updatedAt: now,
      invitedBy: access.claims.userId,
    });
    // The first life's dispatch is filed under the old generation's key (ADR 0037), so until the
    // new approval queues one the invitation reads AWAITING_APPROVAL (BG-11).
    delete membership.dispatch;
  } else {
    membership = {
      id: randomUUID(),
      organisationId,
      userId: user.id,
      status: 'PENDING_APPROVAL',
      type: input.membershipType,
      primaryBranchId: input.primaryBranchId,
      createdAt: now,
      updatedAt: now,
      invitedBy: access.claims.userId,
    };
    state.memberships.push(membership);
  }
  for (const row of input.branches) {
    state.branchAssignments.push({
      id: randomUUID(),
      organisationId,
      userId: user.id,
      branchId: row.branchId,
      type: row.type,
      status: 'ACTIVE',
      assignedAt: now,
    });
  }
  for (const row of input.roles) {
    state.roleAssignments.push({
      id: randomUUID(),
      organisationId,
      userId: user.id,
      roleId: row.roleId,
      scopeType: row.scopeType === 'BRANCH' ? 'BRANCH' : 'TENANT',
      branchId: row.branchId,
      status: 'ACTIVE',
    });
  }
  recordAuditEvent(
    state,
    access,
    revoked
      ? {
          entityType: 'MEMBERSHIP',
          entityId: membership.id,
          subjectUserId: user.id,
          action: 'membership.reinvite',
          reason: null,
        }
      : { entityType: 'USER', entityId: user.id, action: 'user.invite', reason: null },
  );
  return {
    user_id: user.id,
    membership_id: membership.id,
    user_status: user.status,
    membership_status: membership.status,
  };
}

export const invitationRoutes: Route[] = [
  route('POST', '/api/v1/tenant/users', async (context) => {
    const access = requireContext(context);
    requireTenantContext(access);
    // user.invite and the views it implies, tenant-wide (ADR 0030).
    requirePermission(access, 'user.invite');
    const body = objectBody(await readBody(context.req), INVITE_KEYS);
    const input = readInvitation(body);
    requireAssignAt(access, [...new Set(input.branches.map((row) => row.branchId))]);
    // Every rule runs inside `produce`, so a refusal stores nothing and a retry with the same key
    // runs again (contract §A); a success replays for the same key.
    sendIdempotent(context, body, () => invite(context.state, access, input), 201);
  }),
];
