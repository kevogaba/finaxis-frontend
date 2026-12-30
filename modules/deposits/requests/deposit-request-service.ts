import 'server-only';
import { cache } from 'react';
import { load, type Loaded } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { familyInfo, type DepositFamily } from '../families';
import {
  depositHoldPageSchema,
  depositRequestPageSchema,
  depositRequestSchema,
  type DepositRequest,
} from './deposit-request-contract';

/** One request, read once per request of the page. `async`, so a malformed id rejects instead of
 * throwing past `load()`. */
export const getDepositRequest = cache(async (family: DepositFamily, requestId: string) => {
  return await apiGet(
    `${familyInfo(family).requestsApi}/${uuidSchema.parse(requestId)}`,
    depositRequestSchema,
  );
});

/**
 * The request about an account that waits, or `null`. The platform lists requests by status only
 * (DG-9), so this looks among the family's newest 100 that wait. `sure` is false when there are more
 * than that and none is about this account.
 */
export const waitingRequest = cache(
  async (
    family: DepositFamily,
    accountId: string,
  ): Promise<Loaded<{ request: DepositRequest | null; sure: boolean }>> => {
    const read = await load(
      apiGet(
        `${familyInfo(family).requestsApi}${toQueryString({ status: 'PENDING', page: 0, size: 100 })}`,
        depositRequestPageSchema,
      ),
    );
    if (!read.ok) return read;
    const { items, page } = read.value;
    const request = items.find((one) => one.accountId === accountId) ?? null;
    return {
      ok: true,
      value: { request, sure: request !== null || page.totalItems <= items.length },
    };
  },
);

/** The legal hold a request asks to lift, or `null` when it isn't among the account's first 100, what
 * is in force first. A request names only its id. */
export async function heldBy(
  family: DepositFamily,
  { accountId, holdId }: Pick<DepositRequest, 'accountId' | 'holdId'>,
) {
  const { items } = await listDepositHolds(family, accountId, { page: 0, size: 100 });
  return items.find(({ id }) => id === holdId) ?? null;
}

/** One page of what is held of an account's money, what is in force first. */
export async function listDepositHolds(
  family: DepositFamily,
  accountId: string,
  { page, size }: { page: number; size: number },
) {
  return await apiGet(
    `${familyInfo(family).accountsApi}/${uuidSchema.parse(accountId)}/holds${toQueryString({ page, size })}`,
    depositHoldPageSchema,
  );
}
