'use client';

import { useRef, useState } from 'react';
import Button from '@mui/material/Button';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';
import { reverseSharePayment } from '../share-account-actions';

interface ReversePaymentButtonProps {
  movementId: string;
  receiptNumber: string;
  /** Formatted, as is what the account goes back to. */
  amount: string;
  goesBackTo: string;
  contextOrganisationId: string;
}

/** Undoes a payment recorded by mistake, where this person can do it now. */
export function ReversePaymentButton({
  movementId,
  receiptNumber,
  amount,
  goesBackTo,
  contextOrganisationId,
}: ReversePaymentButtonProps) {
  const notify = useToast();
  const [open, setOpen] = useState(false);
  const waits = useRef(false);
  const reverse = async (previous: ActionResult | null, formData: FormData) => {
    formData.set('movementId', movementId);
    const result = await reverseSharePayment(previous, formData);
    waits.current = result.waits === true;
    return result;
  };
  return (
    <>
      <Button
        size="small"
        color="error"
        aria-label={`Reverse payment ${receiptNumber}`}
        onClick={() => {
          setOpen(true);
        }}
      >
        Reverse
      </Button>
      <ReasonDialog
        open={open}
        title={`Reverse payment ${receiptNumber}?`}
        description={`${amount} comes off this account, which goes back to ${goesBackTo}. The receipt number can’t be used again. If your institution asks for a second person, the payment stays until they approve.`}
        confirmLabel="Reverse payment"
        reason="required"
        reasonHelperText="Shown beside the reversal on this account."
        action={reverse}
        tone="error"
        onClose={() => {
          setOpen(false);
        }}
        onSuccess={() => {
          setOpen(false);
          notify(waits.current ? 'Reversal sent for approval' : 'Payment reversed');
        }}
        contextOrganisationId={contextOrganisationId}
      />
    </>
  );
}
