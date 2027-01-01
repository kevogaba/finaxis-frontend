import type { StatusTone } from '@/components/data-display/status-chip';
import { canActAtBranch, canAnywhere, type PermissionHolder } from '@/auth/permissions';
import { toQueryString } from '@/lib/api/query-string';
import type { ProblemView } from '@/lib/api/problem';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate } from '@/lib/format';
import {
  POST_INTER_BRANCH,
  RECEIPT_RECORD,
  TILL_SESSION_OPERATE,
  viewsReceipts,
  viewsSettlementAccounts,
} from '../payments-permissions';
import type { HeldTill } from '../tills/till-contract';
import type { Channel, MemberObligations, PartType, ReceiptStatus } from './receipt-contract';

export const RECEIPTS_PATH = '/payments/receipts';
export const receiptPath = (receiptId: string) => `${RECEIPTS_PATH}/${receiptId}`;
export const TAKE_CASH_PATH = '/payments/till/take';
/** The address holds ids and an amount, never the member's name or number. */
export const takeCashPath = (
  memberId: string,
  amount?: string,
  approvalId?: string,
  /** The loan that all of it is for, whatever the by-laws would pay first. */
  loanId?: string,
) =>
  `${TAKE_CASH_PATH}${toQueryString({
    member: memberId,
    amount,
    approval: approvalId,
    loan: loanId,
  })}`;

export const RECEIVE_PATH = `${RECEIPTS_PATH}/new`;
/** Whose money arrived in an account: a member's, an employer's for its staff, or nobody knows. */
export type Payer = { from: 'member' | 'employer'; id: string } | { from: 'unknown' };
/** As for cash, the address holds ids and an amount alone. */
export const receivePath = (accountId: string, amount: string, payer: Payer) =>
  `${RECEIVE_PATH}${toQueryString({
    account: accountId,
    amount,
    from: payer.from,
    ...(payer.from !== 'unknown' && { id: payer.id }),
  })}`;

/** Starts with the payer known: where the money is and how much are asked next. */
export const receiveFromPath = (memberId: string) =>
  `${RECEIVE_PATH}${toQueryString({ from: 'member', id: memberId })}`;

/** The payer an address names, or `null` when it names none. */
export function payerIn(query: URLSearchParams): Payer | null {
  const from = query.get('from');
  if (from === 'unknown') return { from };
  const id = query.get('id') ?? '';
  return (from === 'member' || from === 'employer') && UUID_PATTERN.test(id) ? { from, id } : null;
}

/** Whether the holder records money that arrived, in some branch. Which accounts there are is read
 * tenant-wide. */
export const recordsReceipts = (holder: PermissionHolder): boolean =>
  viewsReceipts(holder) && canAnywhere(holder, RECEIPT_RECORD) && viewsSettlementAccounts(holder);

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
  // A loan's name is its number alone.
  if (name) return type === 'LOAN' ? `Loan ${name}` : name;
  if (type !== 'FEE') return PART_LABELS[type];
  if (reference.startsWith('cheque:')) return 'Bounced cheque fee';
  return reference.startsWith('entrance-fee:') ? 'Entrance fee' : PART_LABELS.FEE;
}

const NO_REFERENCE = 'COUNTER-';

/** Every receipt has a reference. Cash without a deposit slip gets one made from the form's own key,
 * so a second try of the same form is the same receipt. */
export const counterReference = (idempotencyKey: string): string =>
  `${NO_REFERENCE}${idempotencyKey.replaceAll('-', '').slice(0, 12).toUpperCase()}`;

/** The reference somebody typed; `null` for one made for them. A cheque's is made of its bank, its
 * number and the member's id, and only its number is read out. */
export const typedReference = (reference: string): string | null =>
  reference.startsWith(NO_REFERENCE)
    ? null
    : reference.replace(/^CHEQUE:[0-9A-Z]+:([0-9A-Z]+):.*$/, 'Cheque $1');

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

export interface ObligationRow {
  name: string;
  /** What is due now. */
  due: string;
  accepts: string | null;
  /** Since when it is due, or where it is kept, when that isn't where the money is. */
  note: string | null;
}

/** What a member can pay, as the split shows it, for money at `branchId`. */
export const obligationRows = (
  { obligations }: MemberObligations,
  branchId: string,
  branchLabel: (id: string) => string,
): ObligationRow[] =>
  obligations.map((one) => ({
    name: partName(one.type, one.reference, one.name),
    due: one.due,
    accepts: one.accepts,
    note:
      [
        one.dueSince && `Due since ${formatBusinessDate(one.dueSince, 'short')}`,
        one.branchId !== branchId && `Kept at ${branchLabel(one.branchId)}`,
      ]
        .filter(Boolean)
        .join(' · ') || null,
  }));

/** The branches a payment goes to, as the by-laws split it. */
export const branchesPaid = ({ obligations, plan }: MemberObligations): string[] =>
  obligations.flatMap(({ type, reference, branchId }) =>
    plan?.parts.some((part) => part.type === type && part.reference === reference)
      ? [branchId]
      : [],
  );

/** Why what a member can pay couldn't be read. */
export const explainObligations = (problem: ProblemView): ProblemView =>
  problem.code === 'payments.receipt_member_left'
    ? {
        ...problem,
        title: 'This member has left the institution',
        message: 'No money is taken for somebody who has left.',
      }
    : problem;
