import 'server-only';
import { cache } from 'react';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { userPageSchema, userSummarySchema } from '@/modules/administration/users/user-contract';
import type { UserListQuery } from '@/modules/administration/users/user-query';
import { institutionUserListApiPath } from './institution-user-query';

const id = (value: string) => uuidSchema.parse(value).toLowerCase();

export async function listInstitutionUsers(tenantId: string, query: UserListQuery) {
  return await apiGet(institutionUserListApiPath(id(tenantId), query), userPageSchema);
}

/** One read per request: `UserInTenantSummary` (contract §E.2), 10's schema. */
export const getInstitutionUser = cache(async (tenantId: string, userId: string) => {
  return await apiGet(
    `/api/v1/platform/tenants/${id(tenantId)}/users/${id(userId)}`,
    userSummarySchema,
  );
});
