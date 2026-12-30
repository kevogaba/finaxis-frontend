import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import { operatesTills, RECEIPT_RECORD, viewsReceipts } from '../payments-permissions';
import { recordsReceipts } from '../receipts/receipt-rules';

export const memberPaymentsPath = (memberId: string) => `/members/${memberId}/payments`;
/** Using what one branch holds for a member. */
export const heldMoneyPath = (memberId: string, branchId: string) =>
  `/members/${memberId}/held-money/${branchId}`;
export const heldMoneyApi = (memberId: string) => `/api/v1/members/${memberId}/held-money`;

/** No money moves for somebody who has left, except back to them. */
const LEFT = 'EXITED';

/** Whether the holder may use what `branchId` holds for a member to pay what they owe. */
export const usesHeldMoney = (
  holder: PermissionHolder,
  memberStatus: string,
  branchId: string,
): boolean =>
  memberStatus !== LEFT &&
  viewsReceipts(holder) &&
  canActAtBranch(holder, RECEIPT_RECORD, branchId);

/** Whether taking this member's cash is offered. The page says what the till itself is missing. */
export const takesCashFrom = (holder: PermissionHolder, memberStatus: string): boolean =>
  memberStatus !== LEFT && operatesTills(holder);

/** The same for this member's money that is already in a bank account or float. */
export const recordsMoneyFrom = (holder: PermissionHolder, memberStatus: string): boolean =>
  memberStatus !== LEFT && recordsReceipts(holder);
