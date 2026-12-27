import 'server-only';
import { cache } from 'react';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { PermissionHolder } from '@/auth/permissions';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { switchForOwn } from '@/modules/administration/settings/settings-service';
import { exitPageSchema, queuedExitPageSchema, type MemberExit } from './exit-contract';
import { exitQueuePath, type ExitQuery } from './exit-query';
import { isExitMaker } from './exit-rules';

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

/** One page of the society's exits (`member.view`, target-aware), the first to take effect first. */
export const listQueuedExits = (query: ExitQuery) =>
  apiGet(exitQueuePath(query), queuedExitPageSchema);

/** Whether the next decision on this exit needs somebody other than this person. Only who had a
 * hand in it has to know, so nobody else's page reads the setting. */
export async function readExitSwitch(
  exit: Pick<MemberExit, 'withdrawal' | 'requestedBy' | 'makerIds'>,
  userId: string | undefined,
  holder: PermissionHolder,
): Promise<SwitchState> {
  return switchForOwn(
    isExitMaker(exit, userId),
    exit.withdrawal ? 'member_exit_cancellation' : 'member_exit_completion',
    holder,
  );
}
