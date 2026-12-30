'use client';

import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { approveUndo, askToUndo, rejectUndo, withdrawUndo } from '../undo-actions';
import type { UndoAct } from '../undo-rules';

export const UNDO_ACT_LABELS: Record<UndoAct, string> = {
  ask: 'Undo this receipt',
  approve: 'Approve undoing',
  reject: 'Reject undoing',
  withdraw: 'Withdraw request',
};

export interface UndoDialogsProps {
  open: UndoAct | null;
  onClose: () => void;
  receiptId: string;
  /** The request that waits, if there is one. */
  requestId: string | null;
  /** Such as "KES 4,000.00". */
  amount: string;
  /** Whether a member gets banknotes back. */
  cash: boolean;
  contextOrganisationId: string;
}

/** Asking to undo a receipt, and deciding what was asked. */
export function UndoDialogs({
  open,
  onClose,
  receiptId,
  requestId,
  amount,
  cash,
  contextOrganisationId,
}: UndoDialogsProps) {
  const notify = useToast();
  const succeed = (message: string) => () => {
    onClose();
    notify(message);
  };
  const dialog = { contextOrganisationId, onClose };
  const idField = <input type="hidden" name="requestId" value={requestId ?? ''} />;
  return (
    <>
      <ReasonDialog
        {...dialog}
        open={open === 'ask'}
        title="Undo this receipt?"
        description={`A second person decides. Until then the receipt of ${amount} counts, and nothing it paid changes.${
          cash ? ' Give no cash back before they approve.' : ''
        }`}
        confirmLabel="Ask to undo it"
        reason="required"
        reasonLabel="What went wrong"
        tone="error"
        action={askToUndo}
        onSuccess={succeed('Asked to undo this receipt')}
        fields={() => <input type="hidden" name="receiptId" value={receiptId} />}
      />
      <ConfirmDialog
        {...dialog}
        open={open === 'approve'}
        title="Undo this receipt?"
        description={`Everything this receipt of ${amount} paid is taken back. ${
          cash
            ? 'The cash comes out of the till, to be given back.'
            : 'If a bank statement already shows the money, it stays with the institution as unidentified money until somebody says whose it is.'
        }`}
        confirmLabel="Undo it"
        tone="error"
        action={approveUndo}
        onSuccess={succeed('Receipt undone')}
      >
        {idField}
      </ConfirmDialog>
      <ReasonDialog
        {...dialog}
        open={open === 'reject'}
        title="Reject this request?"
        description="The receipt stays as it is. Whoever asked sees your reason."
        confirmLabel="Reject"
        reason="required"
        tone="error"
        action={rejectUndo}
        onSuccess={succeed('Request rejected')}
        fields={() => idField}
      />
      <ConfirmDialog
        {...dialog}
        open={open === 'withdraw'}
        title="Withdraw this request?"
        description="The receipt stays as it is. You can ask again."
        confirmLabel="Withdraw"
        tone="error"
        action={withdrawUndo}
        onSuccess={succeed('Request withdrawn')}
      >
        {idField}
      </ConfirmDialog>
    </>
  );
}
