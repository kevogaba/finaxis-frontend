import 'server-only';
import { cache } from 'react';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { waiverPageSchema, waiverSchema } from './waiver-contract';
import { WAIVERS_API } from './waiver-rules';

interface WaiverQuery {
  loanId: string;
  status?: 'PENDING';
  page: number;
  size: number;
}

/** One page of what was asked to be waived of a loan, the newest first. */
export const listWaivers = async ({ loanId, status, page, size }: WaiverQuery) =>
  await apiGet(
    `${WAIVERS_API}${toQueryString({ loan_id: uuidSchema.parse(loanId), status, page, size })}`,
    waiverPageSchema,
  );

/** One request, read once per request. `async`, so a malformed id rejects instead of throwing past
 * `load()`. */
export const getWaiver = cache(async (waiverId: string) => {
  return await apiGet(`${WAIVERS_API}/${uuidSchema.parse(waiverId)}`, waiverSchema);
});
