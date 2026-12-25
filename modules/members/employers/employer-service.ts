import 'server-only';
import { cache } from 'react';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { employerPageSchema, employerSchema } from './employer-contract';
import { employerListApiPath, type EmployerQuery } from './employer-query';

/** One page of employers, by code. */
export function listEmployers(query: EmployerQuery) {
  return apiGet(employerListApiPath(query), employerPageSchema);
}

/** One employer, read once per request. `async`, so a malformed id rejects instead of throwing past
 * `load()`. */
export const getEmployer = cache(async (employerId: string) => {
  return await apiGet(`/api/v1/tenant/employers/${uuidSchema.parse(employerId)}`, employerSchema);
});
