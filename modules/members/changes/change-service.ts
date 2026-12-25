import 'server-only';
import { cache } from 'react';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { changePageSchema, changeSchema, queuedChangePageSchema } from './change-contract';
import { changeQueuePath, type ChangeQuery } from './change-query';

const path = (memberId: string) => `/api/v1/members/${uuidSchema.parse(memberId)}/changes`;

/** One page of the changes in one status (`member.view`, target-aware), the oldest first. */
export const listQueuedChanges = (query: ChangeQuery) =>
  apiGet(changeQueuePath(query), queuedChangePageSchema);

/** One page of a member's changes, the newest first. */
export const listMemberChanges = (
  memberId: string,
  { page, size }: { page: number; size: number },
) => apiGet(`${path(memberId)}${toQueryString({ page, size })}`, changePageSchema);

export const getMemberChange = cache(async (memberId: string, changeId: string) => {
  return await apiGet(`${path(memberId)}/${uuidSchema.parse(changeId)}`, changeSchema);
});
