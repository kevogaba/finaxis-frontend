import 'server-only';
import { cache } from 'react';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { authorityLimitPageSchema, authorityLimitSchema } from './authority-limit-contract';
import { authorityLimitListApiPath, type AuthorityLimitListQuery } from './authority-limit-query';

/** One bounded page of the tenant's limits, newest first, under `authority_limit.view`. */
export function listAuthorityLimits(query: AuthorityLimitListQuery) {
  return apiGet(authorityLimitListApiPath(query), authorityLimitPageSchema);
}

/**
 * One limit of any status. `async`, so a malformed id rejects (a `load()` failure) instead of
 * throwing synchronously past `load()`. Cached: the record page reads it once per request.
 */
export const getAuthorityLimit = cache(async (limitId: string) => {
  const id = uuidSchema.parse(limitId);
  return await apiGet(`/api/v1/tenant/authority-limits/${id}`, authorityLimitSchema);
});
