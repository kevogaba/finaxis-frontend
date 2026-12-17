import 'server-only';
import { cache } from 'react';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import {
  permissionPageSchema,
  roleAssignmentPageSchema,
  roleDetailSchema,
  rolePageSchema,
  rolePermissionPageSchema,
  type RoleAssignmentStatus,
  type RoleScopeType,
} from './role-contract';
import { roleListApiPath, type RoleListQuery } from './role-query';

interface Paging {
  page: number;
  size: number;
}

export function listRoles(query: RoleListQuery) {
  return apiGet(roleListApiPath(query), rolePageSchema);
}

/** One read per request: the record layout (hero) and its tabs share it. `async`, so a malformed
 * id rejects (a `load()` failure) instead of throwing synchronously past `load()`. */
export const getRole = cache(async (roleId: string) => {
  const id = uuidSchema.parse(roleId);
  return await apiGet(`/api/v1/tenant/roles/${id}`, roleDetailSchema);
});

/** A role's grants, newest first (contract §E.3). */
export async function listRolePermissions(roleId: string, paging: Paging) {
  const id = uuidSchema.parse(roleId);
  const query = toQueryString({ page: paging.page, size: paging.size });
  return await apiGet(`/api/v1/tenant/roles/${id}/permissions${query}`, rolePermissionPageSchema);
}

/** BG-15: no count endpoint, so one `size=1` read; null when unreadable. */
export async function countRolePermissions(roleId: string): Promise<number | null> {
  try {
    return (await listRolePermissions(roleId, { page: 0, size: 1 })).page.totalItems;
  } catch {
    return null;
  }
}

// ponytail: one page of 100 holds every grant (the catalogue has 88 codes, contract §F).
const GRANT_CEILING = 100;

/** Every code the role holds, for the grant drawer's "not yet granted" filter and Remove's view
 * guard; null when unreadable, and when a page doesn't hold them all: a partial set would offer a
 * code already granted and let a view be removed from under a mutation. */
export async function listGrantedCodes(roleId: string): Promise<ReadonlySet<string> | null> {
  try {
    const grants = await listRolePermissions(roleId, { page: 0, size: GRANT_CEILING });
    if (grants.page.hasNext) return null;
    return new Set(grants.items.map((grant) => grant.permissionCode));
  } catch {
    return null;
  }
}

export interface RoleAssignmentFilter {
  roleId?: string;
  userId?: string;
  branchId?: string;
  scopeType?: RoleScopeType;
  status?: RoleAssignmentStatus;
}

const optionalId = (value: string | undefined) =>
  value === undefined ? undefined : uuidSchema.parse(value);

/** `GET /tenant/role-assignments`: newest first, target-aware (BG-03): a branch-scoped
 * `role_assignment.view` reads only BRANCH-scope rows at its branches (`scopedRoleAssignmentView`).
 * Layer 10 reads a user's roles with `{ userId }`; 12 reads a pending user's requested roles. */
export async function listRoleAssignments(filter: RoleAssignmentFilter, paging: Paging) {
  const query = toQueryString({
    user_id: optionalId(filter.userId),
    role_id: optionalId(filter.roleId),
    branch_id: optionalId(filter.branchId),
    scope_type: filter.scopeType,
    status: filter.status,
    page: paging.page,
    size: paging.size,
  });
  return await apiGet(`/api/v1/tenant/role-assignments${query}`, roleAssignmentPageSchema);
}

/** BG-15: one `size=1` read; null when unreadable. It counts assignments, not distinct users
 * (Ruling 11). Cached: the record layout (Archive) and its Overview share it. */
export const countActiveRoleAssignments = cache(async (roleId: string): Promise<number | null> => {
  try {
    const page = await listRoleAssignments({ roleId, status: 'ACTIVE' }, { page: 0, size: 1 });
    return page.page.totalItems;
  } catch {
    return null;
  }
});

/** Whether `userId` holds the role through an ACTIVE assignment at any scope, as the platform's
 * own-access check counts it (#342): one `size=1` read, which needs `role_assignment.view`
 * tenant-wide to see every scope. null when unreadable: not knowing is not "no" (`heldRoleState`).
 * `/auth/me` lists ACTIVE roles only, so this is how a DISABLED one is known. Cached: the record
 * layout and its Permissions tab share it. */
export const holdsRole = cache(async (roleId: string, userId: string): Promise<boolean | null> => {
  try {
    const page = await listRoleAssignments(
      { roleId, userId, status: 'ACTIVE' },
      { page: 0, size: 1 },
    );
    return page.page.totalItems > 0;
  } catch {
    return null;
  }
});

const CATALOGUE_PAGE_SIZE = 100;
// ponytail: the catalogue is 95 codes (contract §J) and grows with each module, so it is read
// page by page. Capped at 5 pages (500 codes); past that `page.hasNext` stays true and the drawer
// says the list is truncated.
const CATALOGUE_PAGE_CEILING = 5;

function readCataloguePage(page: number) {
  return apiGet(
    `/api/v1/tenant/permissions?page=${page}&size=${CATALOGUE_PAGE_SIZE}&sort_by=permissionCode&sort_dir=ASC`,
    permissionPageSchema,
  );
}

/** The permission catalogue, every status: granted DEPRECATED/DISABLED codes still need their
 * names. One merged page, whose `hasNext` is true only when the ceiling cut the walk short. null
 * without `permission.view` or when unreadable. */
export const getPermissionCatalogue = cache(async () => {
  try {
    let merged = await readCataloguePage(0);
    for (let page = 1; merged.page.hasNext && page < CATALOGUE_PAGE_CEILING; page += 1) {
      const next = await readCataloguePage(page);
      merged = { items: [...merged.items, ...next.items], page: next.page };
    }
    return merged;
  } catch {
    return null;
  }
});
