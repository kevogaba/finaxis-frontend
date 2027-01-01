import 'server-only';
import { cache } from 'react';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { DecisionStatus } from '../lending-decision';
import { insiderPageSchema, insiderSchema } from './insider-contract';

export const INSIDERS_API = '/api/v1/loan-insiders';

/** One page of the register, the newest entry first. */
export const listInsiders = ({
  page,
  size,
  status,
}: {
  page: number;
  size: number;
  status?: DecisionStatus;
}) => apiGet(`${INSIDERS_API}${toQueryString({ status, page, size })}`, insiderPageSchema);

/** One entry, read once per request. `async`, so a malformed id rejects instead of throwing past
 * `load()`. */
export const getInsider = cache(async (insiderId: string) => {
  return await apiGet(`${INSIDERS_API}/${uuidSchema.parse(insiderId)}`, insiderSchema);
});
