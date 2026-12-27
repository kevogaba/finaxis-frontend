import {
  canActAtBranch,
  canAllAtBranch,
  canAllTenantWide,
  canAnywhere,
  type PermissionHolder,
} from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { divideAmounts, subtractAmounts, sumAmounts } from '@/lib/accounting/money';
import { MEMBER_VIEW } from '@/modules/members/members-permissions';
import { formatShareAmount } from '../products/share-product-rules';
import { SHARE_MOVEMENT_POST, SHARE_MOVEMENT_REVERSE } from '../shares-permissions';
import type { ShareAccount, ShareMovement } from './share-account-contract';
import { SHARE_ACCOUNTS_PATH } from './share-account-rules';
import { sharePaymentSchema } from './payment-schemas';

export const SHARE_PAYMENT_PATH = `${SHARE_ACCOUNTS_PATH}/pay`;

/** The payment form for one member, on one product where it is known. */
export const sharePaymentPath = (memberId: string, productId?: string) =>
  `${SHARE_PAYMENT_PATH}?member=${memberId}${productId === undefined ? '' : `&product=${productId}`}`;

/** `mayHoldMore` of the platform: admitted, and neither leaving nor gone. */
const PAYERS: ReadonlySet<string> = new Set(['ACTIVE', 'DORMANT', 'SUSPENDED']);
export const paysForShares = (memberStatus: string): boolean => PAYERS.has(memberStatus);

/** Whether this person records payments at any branch at all: the form says which branch to select. */
export const recordsPayments = (holder: PermissionHolder): boolean =>
  canAnywhere(holder, MEMBER_VIEW) && canAnywhere(holder, SHARE_MOVEMENT_POST);

/**
 * Whether this person records payments for an account of `branchId` now. The ledger posts only into
 * the branch the session has selected, so at another branch, or at All branches, they select it first.
 */
export function paymentAt(
  holder: PermissionHolder,
  selectedBranchId: string | null,
  branchId: string,
): 'ready' | 'select-branch' | 'none' {
  if (
    !canAnywhere(holder, MEMBER_VIEW) ||
    !canAllAtBranch(holder, withViews([SHARE_MOVEMENT_POST]), branchId)
  ) {
    return 'none';
  }
  return branchId === selectedBranchId ? 'ready' : 'select-branch';
}

/** Whether this person chooses where the account's dividends go: nothing is posted, so the selected
 * branch only has to give them the permission. */
export const choosesPayoutRoute = (
  holder: PermissionHolder,
  account: Pick<ShareAccount, 'status' | 'branchId'>,
): boolean =>
  account.status === 'OPEN' && canActAtBranch(holder, SHARE_MOVEMENT_POST, account.branchId);

/**
 * Whether this person can reverse the account's payments here: the shares permission at its branch,
 * and the ledger's own, which is only ever held for the whole institution.
 */
export const reversesPaymentsOf = (
  holder: PermissionHolder,
  account: Pick<ShareAccount, 'status' | 'branchId'>,
  selectedBranchId: string | null,
): boolean =>
  account.status === 'OPEN' &&
  account.branchId === selectedBranchId &&
  canActAtBranch(holder, SHARE_MOVEMENT_REVERSE, account.branchId) &&
  canAllTenantWide(holder, withViews(['journal.reverse']));

/** Only a payment is reversed here, once, and never by whoever recorded it. */
export const isReversibleBy = (
  movement: Pick<ShareMovement, 'type' | 'reversedByMovementId' | 'createdBy'>,
  userId: string,
): boolean =>
  movement.type === 'CONTRIBUTION' &&
  movement.reversedByMovementId === null &&
  movement.createdBy !== userId;

/** What the account holds once a payment is reversed. */
export const afterReversal = (
  paidAmount: string,
  movement: Pick<ShareMovement, 'amount' | 'currencyCode'>,
): string => formatShareAmount(subtractAmounts(paidAmount, movement.amount), movement.currencyCode);

/** What the account holds once this amount is paid, or `null` until an amount is typed or where what
 * it holds now isn't known. `price` is `undefined` where the product's terms can't be read. */
export function afterPayment(
  option: { paid: string | null; currencyCode: string; price?: string },
  amount: string,
): { label: string; value: string }[] | null {
  const typed = sharePaymentSchema.shape.amount.safeParse(amount);
  if (!typed.success || option.paid === null) return null;
  const { currencyCode, price } = option;
  const paid = sumAmounts([option.paid, typed.data]);
  const rows = [{ label: 'Paid for shares', value: formatShareAmount(paid, currencyCode) }];
  if (price === undefined) return rows;
  const { times, rest } = divideAmounts(paid, price);
  return [
    ...rows,
    { label: 'Whole shares', value: new Intl.NumberFormat('en-GB').format(BigInt(times)) },
    { label: 'Towards the next share', value: formatShareAmount(rest, currencyCode) },
  ];
}
