import 'server-only';
import { serverEnv } from '@/config/env.server';
import { apiGet } from '@/lib/api/tenant-api';
import { platformPendingCountSchema, type TenantStatus } from '../tenants/tenant-contract';
import { listTenants } from '../tenants/tenant-service';
import { DEFAULT_GLOBAL_USER_SORT } from '../users/global-user-query';
import { listGlobalUsers } from '../users/global-user-service';

/** The Needs attention preview: the oldest first, at most `size`. Its `totalItems` is the tile's
 * count too, so pending approval and drafts cost no extra read. */
export function listTenantsInStatus(status: TenantStatus, size: number) {
  return listTenants({ status, sort: { by: 'createdAt', dir: 'ASC' }, page: 0, size });
}

/** BG-15: no count endpoint, one `size=1` read. Rejects on failure, for the page's `load()`. */
export async function countTenantsInStatus(status: TenantStatus): Promise<number> {
  const result = await listTenants({
    status,
    sort: { by: 'createdAt', dir: 'DESC' },
    page: 0,
    size: 1,
  });
  return result.page.totalItems;
}

/** The bell's count (BG-22): the institutions pending approval the caller could approve, from the
 * platform's count route. Rejects on failure, for the bell's `load()`. */
export function readPlatformPendingCount(): Promise<number> {
  return apiGet('/api/v1/platform/approvals/pending-count', platformPendingCountSchema);
}

/** The platform's operators: ACTIVE accounts with a platform membership, the Users directory's own
 * filters for the platform organisation, so the tile's count and its link's list agree. */
export async function countPlatformOperators(): Promise<number> {
  const result = await listGlobalUsers({
    userStatus: 'ACTIVE',
    organisationId: serverEnv.PLATFORM_ORGANISATION_ID.toLowerCase(),
    sort: DEFAULT_GLOBAL_USER_SORT,
    page: 0,
    size: 1,
  });
  return result.page.totalItems;
}
