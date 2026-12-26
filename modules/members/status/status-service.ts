import 'server-only';
import { cache } from 'react';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { queuedStatusRequestPageSchema, statusRequestPageSchema } from './status-contract';
import { statusQueuePath, type StatusQuery } from './status-query';

/** One page of the status changes in one state (`member.view`, target-aware), the oldest first. */
export const listQueuedStatusRequests = (query: StatusQuery) =>
  apiGet(statusQueuePath(query), queuedStatusRequestPageSchema);

/** One page of a member's status changes, the newest first. */
export const listMemberStatusRequests = (
  memberId: string,
  { page, size }: { page: number; size: number },
) =>
  apiGet(
    `/api/v1/members/${uuidSchema.parse(memberId)}/status-requests${toQueryString({ page, size })}`,
    statusRequestPageSchema,
  );

/** The member's newest status change, the only one that can still wait, or `null` for none. Read
 * once for the header and the tab. */
export const getLatestStatusRequest = cache(async (memberId: string) => {
  const { items } = await listMemberStatusRequests(memberId, { page: 0, size: 1 });
  return items[0] ?? null;
});
