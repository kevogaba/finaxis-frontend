import type { StatusTone } from '@/components/data-display/status-chip';
import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import { POST_INTER_BRANCH, RECEIPT_RECORD, TILL_SESSION_OPERATE } from '../payments-permissions';
import type { HeldTill } from '../tills/till-contract';
import type { Channel, PartType, ReceiptStatus } from './receipt-contract';

export const RECEIPTS_PATH = '/payments/receipts';
export const receiptPath = (receiptId: string) => `${RECEIPTS_PATH}/${receiptId}`;
export const TAKE_CASH_PATH = '/payments/till/take';
/** The address holds ids and an amount, never the member's name or number. */
export const takeCashPath = (memberId: string, amount?: string) =>
  `${TAKE_CASH_PATH}?member=${memberId}${amount ? `&amount=${encodeURIComponent(amount)}` : ''}`;

export const CHANNEL_LABELS: Record<Channel, string> = {
  CASH: 'Cash',
  BANK: 'Bank',
  MOBILE_MONEY: 'Mobile money',
  CHEQUE: 'Cheque',
  CHECK_OFF: 'Check-off',
  INTERNAL: 'Money we held',
};

export const RECEIPT_STATUS_LABELS: Record<ReceiptStatus, string> = {
  ALLOCATED: 'Applied',
  UNCLEARED: 'Not cleared yet',
  IN_SUSPENSE: 'Unidentified',
  SPLIT: 'Shared out',
  BOUNCED: 'Bounced',
  REVERSED: 'Undone',
};
export const RECEIPT_TONES: Record<ReceiptStatus, StatusTone> = {
  ALLOCATED: 'success',
  UNCLEARED: 'info',
  IN_SUSPENSE: 'warning',
  SPLIT: 'success',
  BOUNCED: 'error',
  REVERSED: 'default',
};

export const SCOPED_RECEIPTS_NOTE = 'Only receipts of branches you can view are shown.';

const PART_LABELS: Record<PartType, string> = {
  FEE: 'Fee',
  LOAN: 'Loan',
  SHARES: 'Shares',
  DEPOSIT: 'Deposit',
  HELD: 'Held for the member',
};

/** What a part of a receipt pays, by the name the institution gives it where that is known. */
export function partName(type: PartType, reference: string, name?: string | null): string {
  if (name) return name;
  if (type !== 'FEE') return PART_LABELS[type];
  if (reference.startsWith('cheque:')) return 'Bounced cheque fee';
  return reference.startsWith('entrance-fee:') ? 'Entrance fee' : PART_LABELS.FEE;
}

const NO_REFERENCE = 'COUNTER-';

/** Every receipt has a reference. Cash without a deposit slip gets one made from the form's own key,
 * so a second try of the same form is the same receipt. */
export const counterReference = (idempotencyKey: string): string =>
  `${NO_REFERENCE}${idempotencyKey.replaceAll('-', '').slice(0, 12).toUpperCase()}`;

/** The reference somebody typed; `null` for one made for them. */
export const typedReference = (reference: string): string | null =>
  reference.startsWith(NO_REFERENCE) ? null : reference;

/** Why the holder of a till can't take a member's cash with it now, or `null` when they can. */
export function cashRefusal(
  held: HeldTill | null,
  businessDate: string | null,
  holder: PermissionHolder,
): string | null {
  if (!held) return 'You have no till open. Open one under My till first.';
  const { till, session } = held;
  if (till.kind === 'VAULT') return 'You hold a vault. Members pay at a teller’s till.';
  if (session.status !== 'OPEN') {
    return 'Your till was counted, so it takes no more cash. Choose Count again under My till first.';
  }
  if (session.businessDate !== businessDate) {
    return 'Your till is still on an earlier day. Count and close it, then open one for today.';
  }
  if (till.overLimit) {
    return 'Your till holds more than it may. Send cash to the vault before you take more.';
  }
  return canActAtBranch(holder, RECEIPT_RECORD, till.branchId) &&
    canActAtBranch(holder, TILL_SESSION_OPERATE, till.branchId)
    ? null
    : 'Your role doesn’t let you take cash at this till’s branch.';
}

/** Whether money taken in `branchId` can be passed on to what it pays at these branches. */
export const reachesBranches = (
  holder: PermissionHolder,
  branchId: string,
  paidAt: readonly string[],
): boolean =>
  paidAt.every(
    (id) =>
      id === branchId ||
      (canActAtBranch(holder, POST_INTER_BRANCH, branchId) &&
        canActAtBranch(holder, POST_INTER_BRANCH, id)),
  );
