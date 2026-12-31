'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import NextLink from '@/components/navigation/next-link';
import { useToast } from '@/components/providers/toast-provider';
import type { DepositFamily } from '../../families';
import { amendMemberDeposit, removeOpeningAccount } from '../deposit-opening-actions';

interface DepositOpeningRowActionsProps {
  family: DepositFamily;
  batchId: string;
  memberId: string;
  productId: string;
  oldAccountNumber: string | null;
  /** The member, as the row names them. */
  name: string;
  productCode: string;
  currencyCode: string;
  amount: string;
  monthlyAmount: string;
  /** Where a savings account is edited: it has too much to change for a dialog. */
  editHref: string | null;
  contextOrganisationId: string;
}

/** Change or remove one account of a draft. */
export function DepositOpeningRowActions({
  family,
  batchId,
  memberId,
  productId,
  oldAccountNumber,
  name,
  productCode,
  currencyCode,
  amount,
  monthlyAmount,
  editHref,
  contextOrganisationId,
}: DepositOpeningRowActionsProps) {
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
      <input type="hidden" name="family" value={family} />
      <input type="hidden" name="batchId" value={batchId} />
      <input type="hidden" name="memberId" value={memberId} />
      <input type="hidden" name="productId" value={productId} />
      {oldAccountNumber !== null && (
        <input type="hidden" name="oldAccountNumber" value={oldAccountNumber} />
      )}
    </>
  );
  const subject = `${name}, ${oldAccountNumber ?? productCode}`;
  return (
    <Box sx={{ display: 'inline-flex', gap: 1 }}>
      {editHref === null ? (
        <Button
          size="small"
          aria-label={`Edit ${subject}`}
          onClick={() => {
            setOpen('edit');
          }}
        >
          Edit
        </Button>
      ) : (
        <Button size="small" component={NextLink} href={editHref} aria-label={`Edit ${subject}`}>
          Edit
        </Button>
      )}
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
      {editHref === null && (
        <ReasonDialog
          {...shared('edit', "Member's deposits saved")}
          title="Edit member's deposits"
          description={`What ${name} held in ${productCode} on the opening date.`}
          confirmLabel="Save"
          reason="none"
          action={amendMemberDeposit}
          fields={(fieldErrors) => (
            <>
              {ids}
              <TextField
                name="amount"
                label={`Balance (${currencyCode})`}
                required
                defaultValue={amount}
                error={Boolean(fieldErrors.amount)}
                helperText={fieldErrors.amount}
                slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 24 } }}
              />
              <TextField
                name="monthlyAmount"
                label={`Monthly amount (${currencyCode})`}
                defaultValue={monthlyAmount}
                error={Boolean(fieldErrors.monthlyAmount)}
                helperText={fieldErrors.monthlyAmount ?? 'Optional.'}
                slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 24 } }}
              />
            </>
          )}
        />
      )}
      <ConfirmDialog
        {...shared('remove', 'Account removed from the batch')}
        title="Remove this account?"
        description={
          oldAccountNumber === null
            ? `${name} then opens with no ${productCode} deposits. You can add them again while this is a draft.`
            : `Account ${oldAccountNumber} of ${name} is then not opened. You can add it again while this is a draft.`
        }
        confirmLabel="Remove"
        tone="error"
        action={removeOpeningAccount}
      >
        {ids}
      </ConfirmDialog>
    </Box>
  );
}
