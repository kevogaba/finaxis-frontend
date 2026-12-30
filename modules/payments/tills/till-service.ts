import 'server-only';
import { cache } from 'react';
import { actionableBranchIds, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { getBranchIndexResult } from '@/lib/api/lookups';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import type { Choices } from '../accounts/settlement-account-service';
import { TILL_MANAGE } from '../payments-permissions';
import {
  tillPageSchema,
  tillSchema,
  tillSessionPageSchema,
  type Till,
  type TillSession,
} from './till-contract';
import { tillListApiPath, type TillQuery } from './till-query';

/** One page of tills and vaults, by code. */
export function listTills(query: TillQuery) {
  return apiGet(tillListApiPath(query), tillPageSchema);
}

const tillApiPath = (tillId: string) => `/api/v1/tills/${uuidSchema.parse(tillId)}`;

/** One till, read once per request. `async`, so a malformed id rejects instead of throwing past
 * `load()`. */
export const getTill = cache(async (tillId: string) => {
  return await apiGet(tillApiPath(tillId), tillSchema);
});

/** One page of a till's days, the newest first. */
export async function listTillSessions(tillId: string, paging: { page: number; size: number }) {
  return await apiGet(
    `${tillApiPath(tillId)}/sessions${toQueryString(paging)}`,
    tillSessionPageSchema,
  );
}

/** A till's newest day: `null` for a till nobody has opened, `undefined` where it can't be read. */
export const latestSession = cache(
  async (tillId: string): Promise<TillSession | null | undefined> => {
    const read = await load(listTillSessions(tillId, { page: 0, size: 1 }));
    return read.ok ? (read.value.items[0] ?? null) : undefined;
  },
);

/** The newest day of each till of a page: one read a till, at most the page's size (PG-6). */
export async function latestSessions(
  tills: readonly Till[],
): Promise<ReadonlyMap<string, TillSession | null | undefined>> {
  return new Map(
    await Promise.all(tills.map(async ({ id }) => [id, await latestSession(id)] as const)),
  );
}

/** The branches a new till can stand in: the active ones where this person manages tills. */
export async function tillBranchChoices(holder: PermissionHolder): Promise<Choices> {
  const { entries, capped } = await getBranchIndexResult();
  const options = actionableBranchIds(holder, TILL_MANAGE, entries.keys())
    .filter((id) => (entries.get(id)?.status ?? 'ACTIVE') === 'ACTIVE')
    .map((id) => ({ value: id, label: entries.get(id)?.name ?? `Branch ${shortId(id)}` }));
  return { options, truncated: capped };
}

/** The open business date: `null` when the day isn't open, `undefined` where it can't be read. */
export async function openBusinessDate(): Promise<string | null | undefined> {
  const read = await load(getBusinessDate());
  if (!read.ok) return undefined;
  return read.value.status === 'OPEN' ? read.value.date : null;
}

/** Whether a till's difference needs somebody other than who holds it. Only the holder has to know,
 * so nobody else's page reads the setting. */
export async function readDifferenceSwitch(
  session: TillSession | null | undefined,
  userId: string,
  holder: PermissionHolder,
): Promise<SwitchState> {
  if (session?.differenceStatus !== 'PENDING' || session.tellerId !== userId) return 'on';
  return readMakerCheckerSwitch('till_variances', holder);
}
