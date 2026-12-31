import 'server-only';
import { cache } from 'react';
import { load } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { DepositAccount } from '../accounts/deposit-account-contract';
import { getDepositAccount } from '../accounts/deposit-account-service';
import {
  unclaimedCasePageSchema,
  unclaimedCaseSchema,
  type UnclaimedCase,
} from './unclaimed-contract';
import { UNCLAIMED_API, unclaimedApiPath, type UnclaimedQuery } from './unclaimed-query';

/** One page of cases, the latest first, of the branches the reader may view. */
export const listUnclaimedCases = (query: UnclaimedQuery) =>
  apiGet(unclaimedApiPath(query), unclaimedCasePageSchema);

export const getUnclaimedCase = cache(async (caseId: string) => {
  return await apiGet(`${UNCLAIMED_API}/${uuidSchema.parse(caseId)}`, unclaimedCaseSchema);
});

/** The account of each case, by its id: the platform's list names no balance (DG-12). */
export async function accountsOf(
  cases: readonly Pick<UnclaimedCase, 'accountId'>[],
): Promise<ReadonlyMap<string, DepositAccount>> {
  const read = await Promise.all(
    cases.map(async ({ accountId }) => {
      const account = await load(getDepositAccount('savings', accountId));
      return account.ok ? ([[accountId, account.value.account]] as const) : [];
    }),
  );
  return new Map(read.flat());
}
