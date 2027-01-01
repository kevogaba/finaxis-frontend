'use client';

import { useState } from 'react';
import Button from '@mui/material/Button';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { removeOpeningLoan } from '../loan-opening-actions';

interface RemoveLoanButtonProps {
  /** What names the line. */
  line: Readonly<
    Record<'batchId' | 'memberId' | 'productId' | 'oldLoanNumber' | 'paidOutOn', string>
  >;
  /** The member, as the row names them. */
  name: string;
  contextOrganisationId: string;
}

/** Takes one loan out of a draft. */
export function RemoveLoanButton({ line, name, contextOrganisationId }: RemoveLoanButtonProps) {
  const notify = useToast();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="small"
        color="error"
        aria-label={`Remove ${name}, ${line.oldLoanNumber}`}
        onClick={() => {
          setOpen(true);
        }}
      >
        Remove
      </Button>
      <ConfirmDialog
        open={open}
        contextOrganisationId={contextOrganisationId}
        onClose={() => {
          setOpen(false);
        }}
        onSuccess={() => {
          setOpen(false);
          notify('Loan removed from the batch');
        }}
        title="Remove this loan?"
        description={`Loan ${line.oldLoanNumber} of ${name} is then not opened. You can add it again while this is a draft.`}
        confirmLabel="Remove"
        tone="error"
        action={removeOpeningLoan}
      >
        {Object.entries(line).map(([key, value]) => (
          <input key={key} type="hidden" name={key} value={value} />
        ))}
      </ConfirmDialog>
    </>
  );
}
