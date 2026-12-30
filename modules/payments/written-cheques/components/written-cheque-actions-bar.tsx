'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { useToast } from '@/components/providers/toast-provider';
import { cancelCheque, markPresented } from '../written-cheque-actions';
import type { WrittenChequeAct } from '../written-cheque-rules';

const LABELS: Record<WrittenChequeAct, string> = {
  present: 'The bank paid it',
  cancel: 'Cancel this cheque',
};

/** What became of a cheque the institution wrote, in the record's header. */
export function WrittenChequeActions({
  chequeId,
  subject,
  acts,
  contextOrganisationId,
}: {
  chequeId: string;
  /** Such as "Cheque 000912, KES 80,000.00". */
  subject: string;
  acts: readonly WrittenChequeAct[];
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState<WrittenChequeAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const succeed = (message: string) => () => {
    close();
    notify(message);
  };
  const action = (id: WrittenChequeAct): HeaderAction | undefined =>
    acts.includes(id)
      ? {
          id,
          label: LABELS[id],
          danger: id === 'cancel',
          onSelect: () => {
            setOpen(id);
          },
        }
      : undefined;
  const idField = <input type="hidden" name="chequeId" value={chequeId} />;
  const dialog = { contextOrganisationId, onClose: close };
  return (
    <>
      <HeaderActions subject={subject} primary={action('present')} secondary={action('cancel')} />
      <ConfirmDialog
        {...dialog}
        open={open === 'present'}
        title="Did the bank pay this cheque?"
        description={`${subject}. Check the statement first. The payout then counts as paid, and this can’t be taken back here.`}
        confirmLabel={LABELS.present}
        tone="primary"
        action={markPresented}
        onSuccess={succeed('Cheque marked as paid')}
      >
        {idField}
      </ConfirmDialog>
      <ConfirmDialog
        {...dialog}
        open={open === 'cancel'}
        title="Cancel this cheque?"
        description={`${subject}. Ask the bank to stop it first. The payout then fails, and the member is owed the money again.`}
        confirmLabel={LABELS.cancel}
        tone="error"
        action={cancelCheque}
        onSuccess={succeed('Cheque cancelled')}
      >
        {idField}
      </ConfirmDialog>
    </>
  );
}
