import 'server-only';
import type { PermissionHolder } from '@/auth/permissions';
import { apiGet } from '@/lib/api/tenant-api';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import { payoutAccountPageSchema, type PayoutAccount } from './payout-account-contract';
import { payoutAccountListApi, type PayoutAccountQuery } from './payout-account-query';
import { payoutAccountsApi } from './payout-account-rules';

/** One page of every member's accounts, the newest proposal first. */
export const listPayoutAccounts = (query: PayoutAccountQuery) =>
  apiGet(payoutAccountListApi(query), payoutAccountPageSchema);

/** One member's newest 100 accounts: at most one of each kind is in use, and one waits. */
export const getMemberPayoutAccounts = async (
  memberId: string,
): Promise<readonly PayoutAccount[]> => {
  const { items } = await apiGet(
    `${payoutAccountsApi(memberId)}?page=0&size=100`,
    payoutAccountPageSchema,
  );
  return items;
};

/** Whether a proposal needs somebody other than who made it. Only they have to know, so nobody
 * else's page reads the setting. */
export async function readPayoutAccountSwitch(
  account: Pick<PayoutAccount, 'status' | 'proposedBy'>,
  userId: string,
  holder: PermissionHolder,
): Promise<SwitchState> {
  if (account.status !== 'PENDING' || account.proposedBy !== userId) return 'on';
  return readMakerCheckerSwitch('member_payout_accounts', holder);
}
