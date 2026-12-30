'use client';

import { useState } from 'react';
import TextField from '@mui/material/TextField';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import {
  approveTransfer,
  cancelTransfer,
  receiveTransfer,
  rejectTransfer,
  withdrawTransfer,
} from '../transfer-actions';
import type { TransferAct } from '../transfer-rules';

const LABELS: Record<TransferAct, string> = {
  receive: 'Receive the cash',
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Withdraw',
  cancel: 'Call off',
};
const PRIMARY: readonly TransferAct[] = ['receive', 'approve'];
const DANGER: readonly TransferAct[] = ['reject', 'withdraw', 'cancel'];

interface TransferActionsProps {
  transferId: string;
  /** Such as "KES 50,000.00 to Head Office vault". */
  subject: string;
  currencyCode: string;
  acts: readonly TransferAct[];
  contextOrganisationId: string;
}

/** The transfer record's header actions. */
export function TransferActions({
  transferId,
  subject,
  currencyCode,
  acts,
  contextOrganisationId,
}: TransferActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<TransferAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const succeed = (message: string) => () => {
    close();
    notify(message);
  };
  const items = acts.map((id): HeaderAction => ({
    id,
    label: LABELS[id],
    danger: DANGER.includes(id),
    onSelect: () => {
      setOpen(id);
    },
  }));
  const primary = items.find(({ id }) => PRIMARY.some((act) => act === id));
  const [secondary, ...more] = items.filter((item) => item !== primary);
  const idField = <input type="hidden" name="transferId" value={transferId} />;
  const dialog = { contextOrganisationId, onClose: close };
  return (
    <>
      <HeaderActions subject={subject} primary={primary} secondary={secondary} more={more} />
      <ReasonDialog
        {...dialog}
        open={open === 'receive'}
        title="Receive the cash?"
        description="Count it first. It must be exactly what was sent: if it isn't, count again or have a supervisor call the transfer off."
        confirmLabel={LABELS.receive}
        reason="none"
        action={receiveTransfer}
        onSuccess={succeed('Cash received')}
        fields={(errors) => (
          <>
            {idField}
            <input type="hidden" name="currencyCode" value={currencyCode} />
            <TextField
              name="countedAmount"
              label={`Counted (${currencyCode})`}
              required
              autoComplete="off"
              error={Boolean(errors.countedAmount)}
              helperText={errors.countedAmount}
              slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 24 } }}
            />
          </>
        )}
      />
      <ConfirmDialog
        {...dialog}
        open={open === 'approve'}
        title="Approve this transfer?"
        description={`${subject}. The cash moves only once whoever holds the other till has counted and received it.`}
        confirmLabel={LABELS.approve}
        tone="primary"
        action={approveTransfer}
        onSuccess={succeed('Transfer approved')}
      >
        {idField}
      </ConfirmDialog>
      <ConfirmDialog
        {...dialog}
        open={open === 'withdraw'}
        title="Withdraw this request?"
        description="The cash stays in your till. You can ask again."
        confirmLabel={LABELS.withdraw}
        tone="error"
        action={withdrawTransfer}
        onSuccess={succeed('Request withdrawn')}
      >
        {idField}
      </ConfirmDialog>
      <ReasonDialog
        {...dialog}
        open={open === 'reject'}
        title="Reject this transfer?"
        description="The cash stays where it is. The person who asked sees your reason."
        confirmLabel={LABELS.reject}
        reason="required"
        tone="error"
        action={rejectTransfer}
        onSuccess={succeed('Transfer rejected')}
        fields={() => idField}
      />
      <ReasonDialog
        {...dialog}
        open={open === 'cancel'}
        title="Call this transfer off?"
        description="It was approved but not received yet. The cash stays in the till that sent it, and the reason is kept on the record."
        confirmLabel={LABELS.cancel}
        reason="required"
        tone="error"
        action={cancelTransfer}
        onSuccess={succeed('Transfer called off')}
        fields={() => idField}
      />
    </>
  );
}
