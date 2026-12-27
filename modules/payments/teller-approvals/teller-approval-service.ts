import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import {
  tellerApprovalPageSchema,
  tellerApprovalSchema,
  type TellerApproval,
} from './teller-approval-contract';
import {
  TELLER_APPROVALS_API,
  tellerApprovalListApiPath,
  type TellerApprovalQuery,
} from './teller-approval-query';

/** One page of requests, the newest first. */
export const listTellerApprovals = (query: TellerApprovalQuery) =>
  apiGet(tellerApprovalListApiPath(query), tellerApprovalPageSchema);

export const getTellerApproval = cache(async (approvalId: string) => {
  return await apiGet(
    `${TELLER_APPROVALS_API}/${uuidSchema.parse(approvalId)}`,
    tellerApprovalSchema,
  );
});

/** Whether a request needs somebody other than the teller. Only the teller has to know, so nobody
 * else's page reads the setting. */
export async function readLimitSwitch(
  { status, requestedBy }: Pick<TellerApproval, 'status' | 'requestedBy'>,
  userId: string,
  holder: PermissionHolder,
): Promise<SwitchState> {
  if (status !== 'PENDING' || requestedBy !== userId) return 'on';
  return readMakerCheckerSwitch('teller_limits', holder);
}

const LIVE_READ = 100;

/** What a teller asked for at this session that is not used yet: approved first, then waiting. The
 * platform can't be asked for one session's (PG-13), so the newest 100 of each are looked through.
 * `null` where they can't be read. */
export async function liveApprovals(
  sessionId: string,
): Promise<{ items: TellerApproval[]; more: boolean } | null> {
  const [approved, pending] = await Promise.all(
    (['APPROVED', 'PENDING'] as const).map((status) =>
      load(listTellerApprovals({ status, page: 0, size: LIVE_READ })),
    ),
  );
  if (!approved?.ok || !pending?.ok) return null;
  return {
    items: [...approved.value.items, ...pending.value.items].filter(
      ({ tillSessionId }) => tillSessionId === sessionId,
    ),
    more: [approved.value, pending.value].some(({ page }) => page.totalItems > LIVE_READ),
  };
}
