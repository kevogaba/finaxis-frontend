'use client';

import { useState } from 'react';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { cancelNotice } from '../withdrawal-actions';
import { payNoticePath } from '../withdrawal-rules';

/** What can be done with a notice that waits. */
export function NoticeActions({
  withdrawalId,
  accountNumber,
  payable,
  contextOrganisationId,
}: {
  withdrawalId: string;
  accountNumber: string;
  /** Its days are over. */
  payable: boolean;
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState(false);
  return (
    <>
      <HeaderActions
        subject={`the withdrawal from ${accountNumber}`}
        primary={payable ? { id: 'pay', label: 'Pay it', href: payNoticePath(withdrawalId) } : null}
        secondary={{
          id: 'cancel',
          label: 'Take the notice back',
          onSelect: () => {
            setOpen(true);
          },
        }}
      />
      <ConfirmDialog
        open={open}
        title="Take this notice back?"
        description="The member no longer wants the money. They can give notice again, and the days start over."
        confirmLabel="Take it back"
        action={cancelNotice}
        onClose={() => {
          setOpen(false);
        }}
        onSuccess={() => {
          setOpen(false);
          notify('Notice taken back');
        }}
        contextOrganisationId={contextOrganisationId}
      >
        <input type="hidden" name="withdrawalId" value={withdrawalId} />
      </ConfirmDialog>
    </>
  );
}
