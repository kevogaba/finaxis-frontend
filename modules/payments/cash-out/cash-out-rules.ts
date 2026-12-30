import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import { compareAmounts } from '@/lib/accounting/money';
import { MY_TILL_PATH } from '../my-till/my-till-rules';
import { TILL_SESSION_OPERATE, viewsPayouts } from '../payments-permissions';
import type { Payout } from '../payouts/payout-contract';
import { paidByTeller } from '../payouts/payout-rules';
import { reachesBranches } from '../receipts/receipt-rules';
import type { HeldTill } from '../tills/till-contract';

/** Paying a member in cash at the reader's own till (platform #578, ADR 0067 M4, M11). */

export const PAY_CASH_PATH = `${MY_TILL_PATH}/pay`;
/** What waits to be paid in cash to one member. */
export const memberCashPath = (memberId: string) => `${PAY_CASH_PATH}?member=${memberId}`;
export const payCashPath = (payoutId: string, approvalId?: string) =>
  `${PAY_CASH_PATH}/${payoutId}${approvalId === undefined ? '' : `?approval=${approvalId}`}`;

/** Savings a member takes out at the till, theirs once they were found. */
export const TILL_SAVINGS_PATH = `${MY_TILL_PATH}/savings`;
export const memberSavingsPath = (memberId: string) => `${TILL_SAVINGS_PATH}?member=${memberId}`;
/** The page that pays savings which just left the account, and whether the teller needs an approval. */
export const takenOutPath = (payoutId: string, above: boolean) =>
  `${PAY_CASH_PATH}/${payoutId}?taken=${above ? 'above' : '1'}`;

/** Why the reader can't pay any member in cash now, or `null` when they can. A till above its limit
 * may still pay: that is how it gets below. */
export function payingRefusal(
  held: HeldTill | null,
  businessDate: string | null,
  holder: PermissionHolder,
): string | null {
  if (!held) return 'You have no till open. Open one under My till first.';
  const { till, session } = held;
  if (till.kind === 'VAULT') return 'You hold a vault. Members are paid at a teller’s till.';
  if (session.status !== 'OPEN') {
    return 'Your till was counted, so it pays nobody. Choose Count again under My till first.';
  }
  if (session.businessDate !== businessDate) {
    return 'Your till is still on an earlier day. Count and close it, then open one for today.';
  }
  return viewsPayouts(holder) && canActAtBranch(holder, TILL_SESSION_OPERATE, till.branchId)
    ? null
    : 'Your role doesn’t let you pay members at this till’s branch.';
}

/** Why this payout can't be paid with this till, or `null` when it can. */
export function payoutRefusal(
  payout: Pick<
    Payout,
    'channel' | 'status' | 'tellerDecides' | 'amount' | 'currencyCode' | 'branchId'
  >,
  { till }: Pick<HeldTill, 'till'>,
  holder: PermissionHolder,
): string | null {
  if (payout.channel !== 'CASH') return 'This isn’t to be paid in cash.';
  const ready = payout.status === 'APPROVED' || paidByTeller(payout);
  if (!ready && payout.status === 'PENDING') return 'It waits for a second person to approve it.';
  if (payout.status === 'CONFIRMED') return 'It was paid already. Don’t pay it again.';
  if (!ready) return 'It isn’t to be paid any more.';
  if (payout.currencyCode !== till.currencyCode) return 'Your till holds another currency.';
  if (!reachesBranches(holder, till.branchId, [payout.branchId])) {
    return 'It belongs to another branch, and your role doesn’t let you pay for that branch. Ask a colleague who may.';
  }
  return compareAmounts(till.cashBalance, payout.amount) < 0
    ? 'Your till holds less than this. Get cash from the vault first.'
    : null;
}
