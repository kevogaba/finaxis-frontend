import 'server-only';
import { cache } from 'react';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { tenantPageSchema } from '@/modules/platform-administration/tenants/tenant-contract';
import { globalUserDetailSchema, globalUserPageSchema } from './global-user-contract';
import { globalUserListApiPath, type GlobalUserListQuery } from './global-user-query';

/** BG-10: every account across all institutions (`user.view` in the platform organisation). */
export function listGlobalUsers(query: GlobalUserListQuery) {
  return apiGet(globalUserListApiPath(query), globalUserPageSchema);
}

/** One read per request. `async`, so a malformed id rejects (a `load()` failure) instead of
 * throwing synchronously past `load()`. */
export const getGlobalUser = cache(async (userId: string) => {
  return await apiGet(
    `/api/v1/platform/users/${uuidSchema.parse(userId).toLowerCase()}`,
    globalUserDetailSchema,
  );
});

/** The most institutions the directory's Institution filter lists. */
export const INSTITUTION_OPTION_LIMIT = 100;

/** The directory's Institution filter: one page of 100 institutions by name, the platform
 * organisation included (`include_platform`, platform #283). Needs `tenant.view`, which a
 * `user.view` holder may lack: the caller leaves the filter out when this read fails. */
export function listInstitutionOptions() {
  return apiGet(
    `/api/v1/platform/tenants${toQueryString({
      include_platform: 'true',
      sort_by: 'displayName',
      sort_dir: 'ASC',
      page: 0,
      size: INSTITUTION_OPTION_LIMIT,
    })}`,
    tenantPageSchema,
  );
}
