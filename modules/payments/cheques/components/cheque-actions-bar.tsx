'use client';

import { useState } from 'react';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { bounceCheque, clearCheque } from '../cheque-actions';
import { BOUNCE_REASONS } from '../cheque-contract';
import { BOUNCE_REASON_LABELS, type ChequeAct } from '../cheque-rules';

const LABELS: Record<ChequeAct, string> = {
  clear: 'The bank has paid it',
  bounce: 'It bounced',
};

/** What the bank did with a cheque, in the record's header. */
export function ChequeActions({
  chequeId,
  subject,
  fee,
  acts,
  contextOrganisationId,
}: {
  chequeId: string;
  /** Such as "Cheque 000184, KES 45,000.00". */
  subject: string;
  /** What the member then owes, in a sentence. */
  fee: string;
  acts: readonly ChequeAct[];
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState<ChequeAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const succeed = (message: string) => () => {
    close();
    notify(message);
  };
  const action = (id: ChequeAct): HeaderAction | undefined =>
    acts.includes(id)
      ? {
          id,
          label: LABELS[id],
          danger: id === 'bounce',
          onSelect: () => {
            setOpen(id);
          },
        }
      : undefined;
  const idField = <input type="hidden" name="chequeId" value={chequeId} />;
  const dialog = { contextOrganisationId, onClose: close };
  return (
    <>
      <HeaderActions subject={subject} primary={action('clear')} secondary={action('bounce')} />
      <ConfirmDialog
        {...dialog}
        open={open === 'clear'}
        title="Does the bank have the money?"
        description={`${subject}. Check the statement first. The money then pays what the member owes, and a cheque that bounces later can’t be marked here.`}
        confirmLabel={LABELS.clear}
        tone="primary"
        action={clearCheque}
        onSuccess={succeed('Cheque cleared')}
      >
        {idField}
      </ConfirmDialog>
      <ReasonDialog
        {...dialog}
        open={open === 'bounce'}
        title="Did this cheque bounce?"
        description={`${subject}. What was booked when it came in is undone. ${fee}`}
        confirmLabel={LABELS.bounce}
        reason="none"
        tone="error"
        action={bounceCheque}
        onSuccess={succeed('Cheque marked as bounced')}
        fields={(errors) => (
          <>
            {idField}
            <TextField
              select
              name="bounceReason"
              label="Why it bounced"
              required
              defaultValue=""
              error={Boolean(errors.bounceReason)}
              helperText={errors.bounceReason}
            >
              {BOUNCE_REASONS.map((reason) => (
                <MenuItem key={reason} value={reason}>
                  {BOUNCE_REASON_LABELS[reason]}
                </MenuItem>
              ))}
            </TextField>
          </>
        )}
      />
    </>
  );
}
