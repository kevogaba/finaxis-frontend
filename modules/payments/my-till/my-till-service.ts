import 'server-only';
import { cache } from 'react';
import { actionableBranchIds, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { Choices } from '../accounts/settlement-account-service';
import { TILL_SESSION_OPERATE } from '../payments-permissions';
import { myTillSchema, tillMovementPageSchema, tillSessionSchema } from '../tills/till-contract';
import { isLive } from '../tills/till-rules';
import { latestSessions, listTills } from '../tills/till-service';

const SESSIONS = '/api/v1/till-sessions';

/** The till this person holds, and what moved through it on their day. */
export const getMyTill = cache(() => apiGet(`${SESSIONS}/mine`, myTillSchema));

export const getTillSession = cache(async (sessionId: string) => {
  return await apiGet(`${SESSIONS}/${uuidSchema.parse(sessionId)}`, tillSessionSchema);
});

/** One page of the cash in and out of a day, the newest first. */
export async function listMovements(sessionId: string, paging: { page: number; size: number }) {
  return await apiGet(
    `${SESSIONS}/${uuidSchema.parse(sessionId)}/movements${toQueryString({ newest_first: 'true', ...paging })}`,
    tillMovementPageSchema,
  );
}

const TILLS_READ = 50;

/** The tills this person can open now: in use, where they operate tills, and that nobody has open. At
 * most 50 are looked at, those of the selected branch where there is one. */
export async function freeTills(
  holder: PermissionHolder,
  branchId: string | null,
  branchLabel: (branchId: string) => string,
): Promise<Choices | null> {
  const read = await load(
    listTills({ status: 'ACTIVE', ...(branchId && { branchId }), page: 0, size: TILLS_READ }),
  );
  if (!read.ok) return null;
  const allowed = new Set(
    actionableBranchIds(
      holder,
      TILL_SESSION_OPERATE,
      read.value.items.map((till) => till.branchId),
    ),
  );
  const tills = read.value.items.filter((till) => allowed.has(till.branchId));
  const sessions = await latestSessions(tills);
  return {
    options: tills
      // One whose day can't be read is offered: the platform refuses it if somebody has it.
      .filter((till) => !isLive(sessions.get(till.id) ?? null))
      .map((till) => ({ value: till.id, label: `${till.name} · ${branchLabel(till.branchId)}` })),
    truncated: read.value.page.totalItems > TILLS_READ,
  };
}
