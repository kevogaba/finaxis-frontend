'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { amendMemberShares, removeMemberShares } from '../opening-shares-actions';

interface OpeningShareRowActionsProps {
  batchId: string;
  memberId: string;
  productId: string;
  name: string;
  productCode: string;
  currencyCode: string;
  amount: string;
  /** ISO, or blank when it isn't known. */
  firstPaidOn: string;
  contextOrganisationId: string;
}

/** Change or remove one member's line of a draft. */
export function OpeningShareRowActions({
  batchId,
  memberId,
  productId,
  name,
  productCode,
  currencyCode,
  amount,
  firstPaidOn,
  contextOrganisationId,
}: OpeningShareRowActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<'edit' | 'remove' | null>(null);
  const shared = (act: 'edit' | 'remove', success: string) => ({
    open: open === act,
    contextOrganisationId,
    onClose: () => {
      setOpen(null);
    },
    onSuccess: () => {
      setOpen(null);
      notify(success);
    },
  });
  const ids = (
    <>
      <input type="hidden" name="batchId" value={batchId} />
      <input type="hidden" name="memberId" value={memberId} />
      <input type="hidden" name="productId" value={productId} />
    </>
  );
  const subject = `${name}, ${productCode}`;
  return (
    <Box sx={{ display: 'inline-flex', gap: 1 }}>
      <Button
        size="small"
        aria-label={`Edit ${subject}`}
        onClick={() => {
          setOpen('edit');
        }}
      >
        Edit
      </Button>
      <Button
        size="small"
        color="error"
        aria-label={`Remove ${subject}`}
        onClick={() => {
          setOpen('remove');
        }}
      >
        Remove
      </Button>
      <ReasonDialog
        {...shared('edit', "Member's shares saved")}
        title="Edit member's shares"
        description={`What ${name} had paid for ${productCode} shares on the opening date.`}
        confirmLabel="Save"
        reason="none"
        action={amendMemberShares}
        fields={(fieldErrors) => (
          <>
            {ids}
            <TextField
              name="amount"
              label={`Amount paid (${currencyCode})`}
              required
              defaultValue={amount}
              error={Boolean(fieldErrors.amount)}
              helperText={fieldErrors.amount}
              slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 24 } }}
            />
            <TextField
              name="firstPaidOn"
              label="First paid on"
              type="date"
              defaultValue={firstPaidOn}
              error={Boolean(fieldErrors.firstPaidOn)}
              helperText={fieldErrors.firstPaidOn ?? 'Optional.'}
              slotProps={{ inputLabel: { shrink: true } }}
            />
          </>
        )}
      />
      <ConfirmDialog
        {...shared('remove', 'Member removed from the opening shares')}
        title="Remove this member's shares?"
        description={`${name} then opens with no ${productCode} shares. You can add them again while this is a draft.`}
        confirmLabel="Remove"
        tone="error"
        action={removeMemberShares}
      >
        {ids}
      </ConfirmDialog>
    </Box>
  );
}
