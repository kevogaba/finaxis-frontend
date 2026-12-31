import 'server-only';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { getRegulatoryProfile } from '@/modules/administration/regulatory-profile/profile-service';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { reachesBranches } from '@/modules/payments/receipts/receipt-rules';
import type { DepositAccount } from '../accounts/deposit-account-contract';
import { listDepositAccounts } from '../accounts/deposit-account-service';
import { viewsAccounts } from '../deposits-permissions';
import type { DepositFamily } from '../families';
import { accountLabel, destinationsOf, type Destination } from './transfer-rules';

/** The most accounts of one family the form offers. */
const MOST_ACCOUNTS = 100;

/** The member's accounts of each family, of the branches the reader may view, and whether some are left
 * out because there are too many. A read that fails rejects: having no other account is something else. */
export async function memberAccounts(
  memberId: string,
  holder: PermissionHolder,
): Promise<Record<DepositFamily, DepositAccount[]> & { more: boolean }> {
  const read = async (family: DepositFamily) => {
    if (!viewsAccounts(holder, family)) return { items: [], more: false };
    const query = { memberId, page: 0, size: MOST_ACCOUNTS };
    const { items, page } = await listDepositAccounts(family, query);
    return { items, more: page.totalItems > items.length };
  };
  const [savings, bosa] = await Promise.all([read('savings'), read('bosa')]);
  return { savings: savings.items, bosa: bosa.items, more: savings.more || bosa.more };
}

/** The member's other accounts that money can go into, of the branches the reader may view. */
export async function memberDestinations(
  from: DepositAccount,
  holder: PermissionHolder,
): Promise<{ destinations: Destination[]; outOfReach: number; more: boolean }> {
  const { more, ...accounts } = await memberAccounts(from.memberId, holder);
  return {
    ...destinationsOf(from, accounts, (branchId) =>
      reachesBranches(holder, from.branchId, [branchId]),
    ),
    more,
  };
}

/** Whether the market lets a member move money to another. Where the reader can't see the law's values,
 * it is offered and the platform decides. */
export async function movesToOthers(holder: PermissionHolder): Promise<boolean> {
  if (!canTenantWide(holder, 'regulatory_policy.view')) return true;
  const read = await load(getRegulatoryProfile());
  if (!read.ok) return true;
  return read.value.parameters.some(
    ({ key, value }) => key === 'member_to_member_transfer_allowed' && value === true,
  );
}

/** The savings account with this number, as whoever moves money to it checks it: whose it is. */
export async function savingsByNumber(
  number: string,
  holder: PermissionHolder,
): Promise<(Destination & { memberId: string; member: string | null }) | null> {
  const { items } = await listDepositAccounts('savings', { number, page: 0, size: 2 });
  // The search also takes a member's number, which can stand for several accounts.
  const found = items.find(
    ({ accountNumber }) => accountNumber.toUpperCase() === number.toUpperCase(),
  );
  if (!found) return null;
  const member = (await readMembers([found.memberId], holder)).get(found.memberId);
  return {
    id: found.id,
    family: 'savings',
    label: accountLabel(found),
    memberId: found.memberId,
    member: member?.displayName ?? null,
  };
}
