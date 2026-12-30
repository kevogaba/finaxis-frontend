import type { StatusTone } from '@/components/data-display/status-chip';
import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import { RECEIPT_APPROVE_REVERSAL, RECEIPT_RECORD } from '../payments-permissions';
import type { BounceReason, ReceivedCheque, ReceivedStatus } from './cheque-contract';

export const CHEQUES_PATH = '/payments/cheques';
export const chequePath = (chequeId: string) => `${CHEQUES_PATH}/${chequeId}`;
export const NEW_CHEQUE_PATH = `${CHEQUES_PATH}/new`;
/** The address holds the member's id, never their name or number. */
export const recordChequePath = (memberId: string) => `${NEW_CHEQUE_PATH}?member=${memberId}`;

export const CHEQUE_STATUS_LABELS: Record<ReceivedStatus, string> = {
  RECEIVED: 'Not cleared yet',
  CLEARED: 'Cleared',
  BOUNCED: 'Bounced',
};
export const CHEQUE_TONES: Record<ReceivedStatus, StatusTone> = {
  RECEIVED: 'info',
  CLEARED: 'success',
  BOUNCED: 'error',
};

export const BOUNCE_REASON_LABELS: Record<BounceReason, string> = {
  INSUFFICIENT_FUNDS: 'Not enough money in the account',
  ACCOUNT_CLOSED: 'The account is closed',
  PAYMENT_STOPPED: 'Whoever drew it stopped it',
  NOT_IN_ORDER: 'Something on the cheque is wrong',
  OTHER: 'Another reason the bank gave',
  RECORDED_IN_ERROR: 'We recorded it by mistake (no fee)',
};

export const SCOPED_CHEQUES_NOTE = 'Only cheques of branches you can view are shown.';

export type ChequeAct = 'clear' | 'bounce';

/** What this person can say of a cheque now. Whoever recorded it never says that it bounced: no
 * setting changes that. */
export function chequeActs(
  { status, branchId, recordedBy }: Pick<ReceivedCheque, 'status' | 'branchId' | 'recordedBy'>,
  { userId, holder }: { userId: string; holder: PermissionHolder },
): { acts: ChequeAct[]; note?: string } {
  if (status !== 'RECEIVED') return { acts: [] };
  const acts: ChequeAct[] = [];
  const waits = 'It pays nothing until the bank has the money.';
  if (canActAtBranch(holder, RECEIPT_RECORD, branchId)) acts.push('clear');
  if (!canActAtBranch(holder, RECEIPT_APPROVE_REVERSAL, branchId)) return { acts, note: waits };
  if (recordedBy === userId) {
    return {
      acts,
      note: `${waits} You recorded this cheque, so if it bounces, someone else must say so.`,
    };
  }
  return { acts: [...acts, 'bounce'], note: waits };
}
