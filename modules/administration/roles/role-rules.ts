import { z } from 'zod';
import {
  actionableBranchIds,
  canActAtBranch,
  canAll,
  canAllTenantWide,
  canTenantWide,
  ownAccessBlocked,
  type PermissionHolder,
} from '@/auth/permissions';
import { requiredViews, withViews } from '@/auth/permission-views';
import { humanizeEnum } from '@/components/data-display/status-chip';
import type { Permission, RoleScopeType, RoleStatus } from './role-contract';

interface RoleShape {
  systemRole: boolean;
  status: RoleStatus;
}

export function roleTypeLabel(systemRole: boolean): string {
  return systemRole ? 'System role' : 'Custom role';
}

export const SYSTEM_ROLE_NOTE =
  "System roles come from the platform: their name, status and permissions can't be changed. You can still assign them.";

export const ARCHIVED_ROLE_NOTE =
  "This role is archived. It's kept for history and can't be changed.";

/** A system role is fixed and an archived one final: either change is a 409 (ADR 0035). */
const changeable = (role: RoleShape) => !role.systemRole && role.status !== 'ARCHIVED';

export type RoleLifecycleAction = 'activate' | 'deactivate';

/** RoleManagementService checks each role mutation, and the `role.view` it implies (ADR 0030),
 * tenant-wide (BG-33). */
const holdsRoleMutation = (holder: PermissionHolder, code: string) =>
  canAllTenantWide(holder, withViews([code]));

export function canCreateRole(holder: PermissionHolder): boolean {
  return holdsRoleMutation(holder, 'role.create');
}

export const HELD_ROLE =
  'You hold this role, so adding to it or re-enabling it needs a tenant administrator.';
export const HELD_ROLE_UNKNOWN =
  "We can't tell whether you hold this role, and adding to or re-enabling one you hold needs a tenant administrator.";

export type HeldRole = 'held' | 'not-held' | 'unknown';

/** Whether the caller holds a role, as the platform's own-access check counts it (#342, any scope).
 * `/auth/me` lists ACTIVE roles only, so a DISABLED one needs the assignment read, which only a
 * tenant-wide `role_assignment.view` answers for every scope; without it, or when it failed
 * (`read` null), the answer is unknown and the platform decides. `read` is undefined when none
 * was made. */
export function heldRoleState(input: {
  inProfile: boolean;
  status: string;
  tenantWideView: boolean;
  read: boolean | null | undefined;
}): HeldRole {
  if (input.inProfile) return 'held';
  if (input.status !== 'DISABLED') return 'not-held';
  if (!input.tenantWideView || input.read === null || input.read === undefined) return 'unknown';
  return input.read ? 'held' : 'not-held';
}

/** What the gate treats as held: unknown counts as held for a caller without `user.assign_self`,
 * who would be refused if they do hold it, and as not held for one who holds it (never refused). */
export function treatAsHeld(state: HeldRole, holder: PermissionHolder): boolean {
  return state === 'held' || (state === 'unknown' && ownAccessBlocked(true, holder));
}

/** The one status toggle on offer — custom roles only, since a system role answers 409 (contract
 * §E.3). The role FSM (ADR 0035) deactivates only from ACTIVE and activates only from DISABLED;
 * ARCHIVED is final. `heldByMe`: re-enabling a role you hold adds to your own access (#342). */
export function roleStatusAction(
  role: RoleShape,
  holder: PermissionHolder,
  heldByMe: boolean,
): RoleLifecycleAction | null {
  if (role.systemRole) return null;
  if (role.status === 'ACTIVE') {
    return holdsRoleMutation(holder, 'role.deactivate') ? 'deactivate' : null;
  }
  if (role.status !== 'DISABLED') return null;
  return holdsRoleMutation(holder, 'role.activate') && !ownAccessBlocked(heldByMe, holder)
    ? 'activate'
    : null;
}

/** ACTIVE or DISABLED custom roles; refused with 409 while the role has an ACTIVE assignment. */
export function canArchiveRole(role: RoleShape, holder: PermissionHolder): boolean {
  return changeable(role) && holdsRoleMutation(holder, 'role.archive');
}

export function canEditRole(role: RoleShape, holder: PermissionHolder): boolean {
  return changeable(role) && holdsRoleMutation(holder, 'role.update');
}

/** The drawer browses the catalogue, so granting also needs `permission.view`, which the catalogue
 * route also checks tenant-wide. Adding to a role you hold adds to your own access (#342). */
export function canGrantPermissions(
  role: RoleShape,
  holder: PermissionHolder,
  heldByMe: boolean,
): boolean {
  return (
    changeable(role) &&
    canAllTenantWide(holder, [...withViews(['role.assign_permission']), 'permission.view']) &&
    !ownAccessBlocked(heldByMe, holder)
  );
}

export function canRemovePermissions(role: RoleShape, holder: PermissionHolder): boolean {
  return changeable(role) && holdsRoleMutation(holder, 'role.remove_permission');
}

/** Only an ACTIVE role: a DISABLED one grants nothing (BG-27). The write needs its views (ADR
 * 0030); the drawer's user search reads `/tenant/users`, which needs `user.view` tenant-wide
 * (BG-33). System roles are assignable. */
export function canAssignRole(role: Pick<RoleShape, 'status'>, holder: PermissionHolder): boolean {
  return (
    role.status === 'ACTIVE' &&
    canAll(holder, [...withViews(['user.assign_role']), 'role.view']) &&
    canTenantWide(holder, 'user.view')
  );
}

/** The grant drawer's options: ACTIVE catalogue codes the role lacks. A PLATFORM code grants
 * nothing to a tenant role, and a code that isn't ACTIVE grants nothing at all (V22). */
export function grantableOptions(
  catalogue: readonly Permission[],
  granted: ReadonlySet<string>,
): Permission[] {
  return catalogue.filter(
    (permission) =>
      permission.status === 'ACTIVE' &&
      permission.grantScope === 'TENANT' &&
      // Refused for every role (422, #342): only the seeded administrators hold it.
      permission.code !== 'user.assign_self' &&
      !granted.has(permission.code),
  );
}

/** The views `code` needs: the catalogue's own list when it has the code (it can't go stale), else
 * the copy in `auth/permission-views.ts`, which also serves callers who can't read the catalogue. */
export function viewsOf(code: string, byCode: ReadonlyMap<string, Permission>): readonly string[] {
  return byCode.get(code)?.requiredViewPermissions ?? requiredViews(code);
}

/** The granted mutations, by name, that need `code`: Remove is refused while one is ACTIVE (ADR
 * 0030). Without a catalogue entry a mutation is assumed ACTIVE and named by its code: the
 * platform decides, and a wrongly disabled Remove beats a 400. */
export function neededByNames(
  code: string,
  granted: Iterable<string>,
  byCode: ReadonlyMap<string, Permission>,
): string[] {
  return [...granted]
    .filter(
      (held) =>
        viewsOf(held, byCode).includes(code) && (byCode.get(held)?.status ?? 'ACTIVE') === 'ACTIVE',
    )
    .map((held) => byCode.get(held)?.name ?? held);
}

/** A revoke is checked on the assignment's own scope (BG-03), whichever branch is selected: a
 * TENANT row needs `user.revoke_role` and its view tenant-wide, a BRANCH row tenant-wide or at its
 * branch, after the route's own gate (`canActAtBranch`). */
export function isAssignmentRevocable(
  assignment: { scopeType: RoleScopeType; branchId: string | null },
  holder: PermissionHolder,
): boolean {
  return canActAtBranch(
    holder,
    'user.revoke_role',
    assignment.scopeType === 'BRANCH' ? assignment.branchId : null,
  );
}

/** Institution scope needs `user.assign_role` and its view tenant-wide
 * (`RoleManagementService.requireRoleAssignmentPermission`). */
export function canAssignRoleInstitutionWide(holder: PermissionHolder): boolean {
  return canAllTenantWide(holder, withViews(['user.assign_role']));
}

/** Branch scope is checked on that branch, whichever branch is selected (BG-03). */
export function canAssignRoleAt(holder: PermissionHolder, branchId: string): boolean {
  return canActAtBranch(holder, 'user.assign_role', branchId);
}

/** The branches a holder may name for a BRANCH-scope assignment (`canAssignRoleAt`): from `known`
 * (the branch index) once `user.assign_role` or its view is held tenant-wide, and from where either
 * is held at a branch, so a tenant-wide assigner with a branch-scoped view assigns there. */
export function roleAssignmentBranchIds(
  holder: PermissionHolder,
  known: Iterable<string>,
): string[] {
  return actionableBranchIds(holder, 'user.assign_role', known);
}

/** BG-03: a branch-scoped `role_assignment.view` lists only BRANCH-scope rows, at the ACTIVE
 * branches it covers, whichever branch is selected. */
export function scopedRoleAssignmentView(holder: PermissionHolder): boolean {
  return !canTenantWide(holder, 'role_assignment.view');
}

export const SCOPED_ROLE_ASSIGNMENTS_NOTE =
  'Only branch-scope assignments at branches you can view are shown.';

/** A role-assignment count (`totalItems`), never a branch-scoped view's passed off as the whole. */
export function roleAssignmentCount(count: number, scoped: boolean): string {
  return scoped ? `${count} at branches you can view` : String(count);
}

/** The Assignments card's description. An assigner looking at a DISABLED role is told why Assign
 * is missing (Ruling 10: it grants nothing); everyone is told an ARCHIVED one is final. */
export function assignmentsDescription(
  role: Pick<RoleShape, 'status'>,
  holder: PermissionHolder,
): string {
  if (role.status === 'ARCHIVED') return "This role is archived, so it can't be assigned.";
  // The permission rule lives only in canAssignRole: ask it about the role once it is ACTIVE.
  return role.status !== 'ACTIVE' && canAssignRole({ status: 'ACTIVE' }, holder)
    ? 'Activate this role to assign it.'
    : 'Who holds this role. Institution scope applies everywhere; branch scope only while that branch is selected.';
}

export function scopeLabel(scopeType: RoleScopeType): string {
  return scopeType === 'TENANT' ? 'Institution' : 'Branch';
}

const MODULE_LABELS: Partial<Record<string, string>> = { iam: 'IAM' };

export function moduleLabel(module: string): string {
  return MODULE_LABELS[module] ?? humanizeEnum(module);
}

export interface PermissionGroup {
  module: string;
  label: string;
  permissions: Permission[];
}

/** The catalogue grouped by module: groups by label, permissions by code. */
export function groupByModule(permissions: readonly Permission[]): PermissionGroup[] {
  const groups = new Map<string, Permission[]>();
  for (const permission of permissions) {
    const group = groups.get(permission.module);
    if (group) group.push(permission);
    else groups.set(permission.module, [permission]);
  }
  return [...groups]
    .map(([module, items]) => ({
      module,
      label: moduleLabel(module),
      permissions: items.sort((a, b) => a.code.localeCompare(b.code)),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Codes per grant submit, each its own POST (Ruling 5); the write budget is 120/min. */
export const MAX_GRANTS_PER_SUBMIT = 25;

/** CreateRole (contract §D), shared by the form (RHF) and the Server Action. The backend columns
 * are TEXT; the name and description caps are the frontend's (Ruling 19). */
export const roleDraftSchema = z.object({
  roleCode: z
    .string()
    .trim()
    .regex(/^[A-Z0-9_-]{2,20}$/, 'Use 2–20 capital letters, digits, underscores or hyphens.'),
  roleName: z.string().trim().min(1, 'Enter a role name.').max(100, 'Use at most 100 characters.'),
  description: z.string().trim().max(500, 'Use at most 500 characters.'),
});

export type RoleDraftValues = z.infer<typeof roleDraftSchema>;

/** The edit form: the code shows read-only and is never sent (UpdateRole has no code). */
export const roleEditFormSchema = roleDraftSchema.extend({ roleCode: z.string() });
