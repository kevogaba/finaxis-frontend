import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { getMemberSignatories } from '@/modules/members/record/member-record-service';
import { viewsPayouts } from '@/modules/payments/payments-permissions';
import type { Payout } from '@/modules/payments/payouts/payout-contract';
import { getPayout } from '@/modules/payments/payouts/payout-service';
import { listDepositAccounts } from '../accounts/deposit-account-service';
import { familyInfo } from '../families';
import { accountLabel } from '../transfers/transfer-rules';
import {
  withdrawalOutlookSchema,
  withdrawalPageSchema,
  withdrawalSchema,
  type Withdrawal,
  type WithdrawalOutlook,
} from './withdrawal-contract';
import { WITHDRAWALS_API, withdrawalsApiPath, type WithdrawalQuery } from './withdrawal-query';

/** One page of withdrawals and notices, the latest first, of the branches the reader may view. */
export const listWithdrawals = (query: WithdrawalQuery) =>
  apiGet(withdrawalsApiPath(query), withdrawalPageSchema);

export const getWithdrawal = cache(async (withdrawalId: string) => {
  return await apiGet(`${WITHDRAWALS_API}/${uuidSchema.parse(withdrawalId)}`, withdrawalSchema);
});

/** What a withdrawal of the account would meet now. */
export async function getWithdrawalOutlook(accountId: string) {
  return await apiGet(
    `${familyInfo('savings').accountsApi}/${uuidSchema.parse(accountId)}/withdrawal-outlook`,
    withdrawalOutlookSchema,
  );
}

/** The payout of each withdrawal that has one, by its id, where the reader may see it. */
export async function payoutsOf(
  withdrawals: readonly Pick<Withdrawal, 'payoutId'>[],
  holder: PermissionHolder,
): Promise<ReadonlyMap<string, Payout>> {
  if (!viewsPayouts(holder)) return new Map();
  const read = await Promise.all(
    withdrawals.map(async ({ payoutId }) => {
      if (payoutId === null) return [];
      const payout = await load(getPayout(payoutId));
      return payout.ok ? ([[payoutId, payout.value]] as const) : [];
    }),
  );
  return new Map(read.flat());
}

export interface Signer {
  id: string;
  name: string;
}

/** Who may sign for the member, by name where the reader may see them. */
export async function signersOf(
  memberId: string,
  { requiredSignatories, signatoryMemberIds }: WithdrawalOutlook,
): Promise<Signer[]> {
  if (requiredSignatories === null) return [];
  const read = await load(getMemberSignatories(memberId));
  const names = new Map(
    read.ok ? read.value.signatories.map((one) => [one.memberId, one.displayName]) : [],
  );
  return signatoryMemberIds.map((id) => ({ id, name: names.get(id) ?? `Member ${shortId(id)}` }));
}

/** The most accounts a teller is offered for one member: each is one more read. */
const MOST_AT_TILL = 10;

/** The member's open savings accounts kept at the till's branch, each with what a withdrawal of it would
 * meet now, and how many are left out. */
export async function savingsAtTill(
  memberId: string,
  till: { branchId: string; currencyCode: string },
) {
  const { items, page } = await listDepositAccounts('savings', {
    ...{ memberId, status: 'OPEN' as const, branchId: till.branchId },
    ...{ page: 0, size: MOST_AT_TILL },
  });
  const usable = items.filter(
    ({ savings, currencyCode }) => !savings?.termRunning && currencyCode === till.currencyCode,
  );
  const accounts = await Promise.all(
    usable.map(async (account) => ({
      id: account.id,
      label: accountLabel(account),
      outlook: await getWithdrawalOutlook(account.id),
    })),
  );
  return { accounts, more: page.totalItems > items.length };
}
