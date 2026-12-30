import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import { canReverseJournals } from '@/modules/accounting/posted-journals/posted-rules';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { PAYOUT_APPROVE, PAYOUT_PREPARE, viewsPayouts } from '../payments-permissions';
import type { FailureCode, Payout, PayoutChannel, PayoutStatus } from './payout-contract';

export const PAYOUTS_PATH = '/payments/payouts';
export const payoutPath = (payoutId: string) => `${PAYOUTS_PATH}/${payoutId}`;
/** One member's payouts, among everybody's. */
export const memberPayoutsPath = (memberId: string) => `${PAYOUTS_PATH}?member_id=${memberId}`;
/** Paying back what one branch holds for a member. */
export const payBackPath = (memberId: string, branchId: string) =>
  `/members/${memberId}/held-money/${branchId}/pay-back`;

export const SCOPED_PAYOUTS_NOTE = 'Only payouts of branches you can view are shown.';

export const PAYOUT_CHANNEL_LABELS: Record<PayoutChannel, string> = {
  BANK: 'Bank',
  MOBILE_MONEY: 'Mobile money',
  CASH: 'Cash',
  CHEQUE: 'Cheque',
};

export const PAYOUT_LABELS: Record<PayoutStatus, string> = {
  PENDING: 'Waiting',
  APPROVED: 'Approved',
  ISSUED: 'Sent',
  CONFIRMED: 'Paid',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
};
export const PAYOUT_TONES: Record<PayoutStatus, StatusTone> = {
  PENDING: 'warning',
  APPROVED: 'info',
  ISSUED: 'info',
  CONFIRMED: 'success',
  FAILED: 'error',
  CANCELLED: 'default',
};

export const FAILURE_LABELS: Record<FailureCode, string> = {
  ACCOUNT_INVALID: 'The account isn’t valid',
  NAME_MISMATCH: 'The name doesn’t match the account',
  LIMIT_EXCEEDED: 'It is above a limit of the bank or the mobile money service',
  REJECTED: 'The bank or the mobile money service refused it',
  RETURNED: 'The money came back',
  NOT_SENT: 'It was never sent',
  OTHER: 'Something else',
};

/** What the institution owes the money for. */
export function payoutSource(sourceModule: string): string {
  if (sourceModule === 'deposits') return 'Savings';
  if (sourceModule === 'shares') return 'Dividend';
  return sourceModule === 'payments' ? 'Money held' : 'Other money owed';
}

/** A file pays these, so a file's approval approves them. */
export const paidByFile = (channel: PayoutChannel): channel is 'BANK' | 'MOBILE_MONEY' =>
  channel === 'BANK' || channel === 'MOBILE_MONEY';

/** Savings withdrawn in cash: no approval of its own, because the teller's limit decides. */
export const paidByTeller = ({
  status,
  channel,
  tellerDecides,
}: Pick<Payout, 'status' | 'channel' | 'tellerDecides'>): boolean =>
  tellerDecides && channel === 'CASH' && status === 'PENDING';

export type PayoutAct = 'approve' | 'channel' | 'cancel' | 'confirm' | 'fail';

interface Caller {
  userId: string;
  holder: PermissionHolder;
  /** Whether somebody other than who released the money must approve. */
  secondPerson: SwitchState;
}

type Decided = Pick<
  Payout,
  'status' | 'channel' | 'tellerDecides' | 'batchId' | 'branchId' | 'requestedBy'
>;

/** What this person can do to a payout now. The platform refuses what this page can't know, such as
 * who approved the file it is in. */
export function payoutActs(payout: Decided, { userId, holder, secondPerson }: Caller): PayoutAct[] {
  const { status, channel, batchId, branchId, requestedBy } = payout;
  const prepares = canActAtBranch(holder, PAYOUT_PREPARE, branchId);
  const reverses = canReverseJournals(holder);
  if (status === 'ISSUED') {
    // A cheque is presented or cancelled instead.
    if (!prepares || channel === 'CHEQUE') return [];
    return reverses ? ['confirm', 'fail'] : ['confirm'];
  }
  if (batchId !== null || (status !== 'PENDING' && status !== 'APPROVED')) return [];
  const mine = requestedBy === userId;
  const decides = canActAtBranch(holder, PAYOUT_APPROVE, branchId);
  const acts: PayoutAct[] = [];
  if (status === 'PENDING') {
    const alone = !paidByFile(channel) && !paidByTeller(payout);
    if (decides && alone && !(mine && secondPerson === 'on')) acts.push('approve');
    if (prepares) acts.push('channel');
  }
  // The ledger never lets whoever released the money take it back.
  if (decides && reverses && !mine) acts.push('cancel');
  return acts;
}

/** Where a payout stands, in a sentence, and what comes next. */
export function payoutNote(
  payout: Decided & Pick<Payout, 'failureCode'>,
  { userId, holder, secondPerson }: Caller,
  /** Whether the member has an approved account of this kind; `null` where that isn't known. */
  hasAccount: boolean | null,
): string | undefined {
  const { status, channel, batchId, branchId, requestedBy, failureCode } = payout;
  const mine = requestedBy === userId;
  switch (status) {
    case 'PENDING': {
      if (batchId !== null) return 'It is in a payment file that waits for a second person.';
      if (paidByFile(channel)) {
        return hasAccount === false
          ? `The member has no approved ${
              channel === 'BANK' ? 'bank account' : 'mobile money number'
            }, so no payment file will pay this. Add one, or choose another way.`
          : 'It waits for the next payment file.';
      }
      if (paidByTeller(payout)) {
        return 'A teller can pay it from their till, within their own limit. Above it, or without one, a colleague approves it first.';
      }
      if (!mine || !canActAtBranch(holder, PAYOUT_APPROVE, branchId)) {
        return 'It is paid once a second person approves it.';
      }
      return secondPerson === 'on'
        ? 'You released this money, so a colleague must approve it.'
        : 'You released this money. If your institution lets you approve it yourself, it is recorded as a high-severity event.';
    }
    case 'APPROVED':
      if (batchId !== null) return 'It goes out with its payment file.';
      return channel === 'CASH'
        ? 'A teller can now pay it to the member.'
        : 'A cheque can now be written for it.';
    case 'ISSUED':
      return channel === 'CHEQUE'
        ? 'The cheque was written. It counts as paid once the bank pays it.'
        : 'It was sent. A bank statement that shows it confirms it, or you do.';
    case 'FAILED':
      return `${
        failureCode === null ? 'It didn’t reach the member' : FAILURE_LABELS[failureCode]
      }. The member is owed the money again.`;
    case 'CANCELLED':
      return 'It was cancelled. The member is owed the money again.';
    case 'CONFIRMED':
      return undefined;
  }
}

/** Whether the holder may pay back what `branchId` holds for a member, whoever has left included. */
export const paysHeldMoneyBack = (holder: PermissionHolder, branchId: string): boolean =>
  viewsPayouts(holder) && canActAtBranch(holder, PAYOUT_PREPARE, branchId);
