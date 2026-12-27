import 'server-only';
import { cache } from 'react';
import { canAnywhere, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { MEMBER_VIEW } from '../members-permissions';
import type { MemberRecord } from '../record/member-record-contract';
import { getMember } from '../record/member-record-service';
import {
  dataRequestPageSchema,
  dataRequestSchema,
  expiredRecordPageSchema,
  responsePeriodSchema,
} from './request-contract';
import { dataRequestListPath, PATH, type DataRequestQuery } from './request-query';

/** One page of requests, the nearest due date first. */
export const listDataRequests = (query: DataRequestQuery) =>
  apiGet(dataRequestListPath(query), dataRequestPageSchema);

export const getDataRequest = cache(async (requestId: string) => {
  return await apiGet(`${PATH}/${uuidSchema.parse(requestId)}`, dataRequestSchema);
});

/** One page of the records kept past their time. */
export const listExpiredRecords = ({ page, size }: { page: number; size: number }) =>
  apiGet(`${PATH}/expired-records${toQueryString({ page, size })}`, expiredRecordPageSchema);

/** The days the regulations give to answer, `null` for none, or `undefined` when it can't be read. */
export async function readResponseDays(): Promise<number | null | undefined> {
  const read = await load(apiGet(`${PATH}/response-period`, responsePeriodSchema));
  return read.ok ? read.value : undefined;
}

/** The members on one page of shares, by id: the platform names none there. One the reader can't view,
 * or whose read failed, is left out. */
export async function readMembers(
  ids: readonly string[],
  holder: PermissionHolder,
): Promise<ReadonlyMap<string, MemberRecord>> {
  if (!canAnywhere(holder, MEMBER_VIEW)) return new Map();
  const members = await Promise.all(
    [...new Set(ids)].map(async (id) => {
      const member = await load(getMember(id));
      return member.ok ? ([[id, member.value]] as const) : [];
    }),
  );
  return new Map(members.flat());
}

/** Which of these members' records the reader can open. The platform names them all here and gives no
 * branch, so only a branch-scoped view has to read them. */
export async function openableMembers(
  ids: readonly string[],
  holder: PermissionHolder,
): Promise<ReadonlySet<string>> {
  if (canTenantWide(holder, MEMBER_VIEW)) return new Set(ids);
  return new Set((await readMembers(ids, holder)).keys());
}
