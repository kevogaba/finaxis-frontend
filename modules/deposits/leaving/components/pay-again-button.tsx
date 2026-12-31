'use client';

import { useState } from 'react';
import Button from '@mui/material/Button';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { DepositFamily } from '../../families';
import { payRefundAgain } from '../leaving-actions';

/** Sends one refund again, where this person can now. */
export function PayAgainButton({
  family,
  refundId,
  accountNumber,
  paidTo,
  amount,
  contextOrganisationId,
}: {
  family: DepositFamily;
  refundId: string;
  accountNumber: string;
  paidTo: string;
  /** With its currency. */
  amount: string;
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <Button
        size="small"
        aria-label={`Pay ${paidTo} again, ${accountNumber}`}
        onClick={() => {
          setOpen(true);
        }}
      >
        Pay again
      </Button>
      <ConfirmDialog
        open={open}
        title="Pay this again?"
        description={`${amount} becomes a new payout to ${paidTo}, which waits for its own approval. If they are paid into a bank or mobile money account, check that it is right first.`}
        confirmLabel="Pay again"
        action={payRefundAgain}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          close();
          notify('Sent again');
        }}
      >
        <input type="hidden" name="family" value={family} />
        <input type="hidden" name="id" value={refundId} />
      </ConfirmDialog>
    </>
  );
}
