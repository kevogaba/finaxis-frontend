import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import { compareAmounts } from '@/lib/accounting/money';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import type { MyTill } from '../tills/till-contract';
import { TELLER_TRANSACTION_APPROVE, TILL_SESSION_OPERATE } from '../payments-permissions';
import type { TellerApproval, TellerApprovalStatus } from './teller-approval-contract';

export const TELLER_APPROVALS_PATH = '/payments/teller-approvals';
export const tellerApprovalPath = (id: string) => `${TELLER_APPROVALS_PATH}/${id}`;

export const SCOPED_APPROVALS_NOTE = 'Only requests from tills of branches you can view are shown.';

export const TELLER_APPROVAL_LABELS: Record<TellerApprovalStatus, string> = {
  PENDING: 'To decide',
  APPROVED: 'Approved, not used yet',
  USED: 'Used',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
  EXPIRED: 'Ended with the till’s day',
};
export const TELLER_APPROVAL_TONES: Record<TellerApprovalStatus, StatusTone> = {
  PENDING: 'warning',
  APPROVED: 'info',
  USED: 'success',
  REJECTED: 'error',
  WITHDRAWN: 'default',
  EXPIRED: 'default',
};
export const OPERATION_LABELS: Record<TellerApproval['operation'], string> = {
  RECEIPT: 'Take cash',
  PAYOUT: 'Pay cash',
};

export type TellerApprovalAct = 'approve' | 'reject' | 'withdraw';

interface Caller {
  userId: string;
  holder: PermissionHolder;
  /** The branch of the till it was asked at, `null` where the till can't be read. */
  branchId: string | null;
  /** Whether somebody other than the teller must approve. */
  secondPerson: SwitchState;
}

/** What this person can do to a request that waits, and why the next step isn't theirs. */
export function tellerApprovalActs(
  { status, requestedBy }: Pick<TellerApproval, 'status' | 'requestedBy'>,
  { userId, holder, branchId, secondPerson }: Caller,
): { acts: TellerApprovalAct[]; note?: string } {
  if (status !== 'PENDING' || branchId === null) return { acts: [] };
  const decides = canActAtBranch(holder, TELLER_TRANSACTION_APPROVE, branchId);
  if (requestedBy !== userId) return { acts: decides ? ['approve', 'reject'] : [] };
  const own: TellerApprovalAct[] = canActAtBranch(holder, TILL_SESSION_OPERATE, branchId)
    ? ['withdraw']
    : [];
  if (!decides || secondPerson === 'on') {
    return {
      acts: own,
      note: 'You asked for this, so a colleague whose limit covers it must approve it. This page shows their decision by itself.',
    };
  }
  return {
    acts: ['approve', ...own],
    note: 'You asked for this. If your institution lets you approve it yourself, it is recorded as a high-severity event.',
  };
}

/** Whether the reader can use an approval now: their own, and at the till they still have open today.
 * It is good once, for that member and amount. */
export function usableNow(
  { status, tillSessionId }: Pick<TellerApproval, 'status' | 'tillSessionId'>,
  mine: MyTill | null,
): boolean {
  const session = mine?.held?.session;
  return (
    status === 'APPROVED' &&
    session?.id === tillSessionId &&
    session.status === 'OPEN' &&
    session.businessDate === mine?.businessDate
  );
}

/** The approval taking a member's cash would use: an approved one for exactly this member and amount
 * at this session. */
export const allowsCash = (
  approval: Pick<TellerApproval, 'status' | 'tillSessionId' | 'operation' | 'memberId' | 'amount'>,
  cash: { sessionId: string; memberId: string; amount: string },
): boolean =>
  approval.status === 'APPROVED' &&
  approval.operation === 'RECEIPT' &&
  approval.tillSessionId === cash.sessionId &&
  approval.memberId === cash.memberId &&
  compareAmounts(approval.amount, cash.amount) === 0;

/** The same for paying one payout, which fixes the member and the amount. */
export const allowsPayout = (
  approval: Pick<TellerApproval, 'status' | 'tillSessionId' | 'operation' | 'payoutId'>,
  cash: { sessionId: string; payoutId: string },
): boolean =>
  approval.status === 'APPROVED' &&
  approval.operation === 'PAYOUT' &&
  approval.tillSessionId === cash.sessionId &&
  approval.payoutId === cash.payoutId;
