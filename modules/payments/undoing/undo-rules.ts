import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import { canReverseJournals } from '@/modules/accounting/posted-journals/posted-rules';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { RECEIPT_APPROVE_REVERSAL, RECEIPT_REQUEST_REVERSAL } from '../payments-permissions';
import type { Receipt } from '../receipts/receipt-contract';
import type { UndoRequest, UndoStatus } from './undo-contract';

export const UNDO_REQUESTS_PATH = '/payments/undo-requests';

export const SCOPED_UNDO_NOTE = 'Only requests about receipts of branches you can view are shown.';

export const UNDO_LABELS: Record<UndoStatus, string> = {
  PENDING: 'To decide',
  APPROVED: 'Undone',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};
export const UNDO_TONES: Record<UndoStatus, StatusTone> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'error',
  WITHDRAWN: 'default',
};

/** What became of a request. Money that did come isn't undone, only what it paid. */
export const undoLabel = ({ status, outcome }: Pick<UndoRequest, 'status' | 'outcome'>): string =>
  outcome === 'TO_SUSPENSE' ? 'Moved to unidentified money' : UNDO_LABELS[status];

export type UndoAct = 'ask' | 'approve' | 'reject' | 'withdraw';

interface Caller {
  userId: string;
  holder: PermissionHolder;
  /** The latest request about the receipt, if there is one. */
  request: Pick<UndoRequest, 'status' | 'requestedBy'> | null;
  /** Whether somebody other than the person who asks must approve. */
  secondPerson: SwitchState;
  /** Whether the till that took the cash has closed its day. */
  tillClosed: boolean;
}

const UNDOABLE: readonly Receipt['status'][] = ['ALLOCATED', 'IN_SUSPENSE', 'SPLIT'];

/** What this person can do about undoing a receipt, and why the next step isn't theirs. The platform
 * refuses what this page can't know, such as money in suspense that a statement shows. */
export function undoActs(
  { status, branchId, recordedBy }: Pick<Receipt, 'status' | 'branchId' | 'recordedBy'>,
  { userId, holder, request, secondPerson, tillClosed }: Caller,
): { acts: UndoAct[]; note?: string } {
  const asks = canActAtBranch(holder, RECEIPT_REQUEST_REVERSAL, branchId);
  if (request?.status !== 'PENDING') {
    return { acts: asks && !tillClosed && UNDOABLE.includes(status) ? ['ask'] : [] };
  }
  const decides = canActAtBranch(holder, RECEIPT_APPROVE_REVERSAL, branchId);
  const mine = request.requestedBy === userId;
  const recorded = recordedBy === userId;
  // The ledger never lets the person who posted money reverse it, whatever the setting says.
  const approves =
    decides &&
    !recorded &&
    !tillClosed &&
    canReverseJournals(holder) &&
    !(mine && secondPerson === 'on');
  const closed = tillClosed
    ? ' The till that took this cash has closed its day, so it can’t be undone any more.'
    : '';
  if (mine) {
    return {
      acts: [...(approves ? (['approve'] as const) : []), ...(asks ? (['withdraw'] as const) : [])],
      note: tillClosed
        ? `You asked to undo this.${closed} Withdraw the request.`
        : approves
          ? 'You asked to undo this. If your institution lets you approve it yourself, it is recorded as a high-severity event.'
          : 'You asked to undo this, so a colleague must approve it. The receipt counts until then.',
    };
  }
  return {
    acts: [...(approves ? (['approve'] as const) : []), ...(decides ? (['reject'] as const) : [])],
    note: `Somebody asked to undo this receipt. It counts until a second person approves.${
      closed || (decides && recorded ? ' You recorded it, so a colleague must approve.' : '')
    }`,
  };
}
