import 'server-only';
import { cache } from 'react';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { exitPageSchema } from './exit-contract';

/** One page of a member's exits (`member.view`, target-aware), the newest first. */
export const listMemberExits = (memberId: string, { page, size }: { page: number; size: number }) =>
  apiGet(
    `/api/v1/members/${uuidSchema.parse(memberId)}/exits${toQueryString({ page, size })}`,
    exitPageSchema,
  );

/** The member's newest exit, the only one that can be open, or `null` for none. Read once for the
 * header, the tab and the forms. */
export const getLatestExit = cache(async (memberId: string) => {
  const { items } = await listMemberExits(memberId, { page: 0, size: 1 });
  return items[0] ?? null;
});
