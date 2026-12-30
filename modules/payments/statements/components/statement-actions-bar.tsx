'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { useToast } from '@/components/providers/toast-provider';
import { matchAgain } from '../statement-actions';

/** Compares the lines that wait with the books again, from the statement's header. */
export function MatchAgain({
  statementId,
  subject,
  contextOrganisationId,
}: {
  statementId: string;
  /** Such as "Main bank account, 27 Dec 2026". */
  subject: string;
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <HeaderActions
        subject={subject}
        secondary={{
          id: 'match',
          label: 'Compare again',
          onSelect: () => {
            setOpen(true);
          },
        }}
      />
      <ConfirmDialog
        open={open}
        title="Compare the lines again?"
        description="Do this once what was missing is recorded. Lines that nothing explains yet are compared with your records again. It also happens every night."
        confirmLabel="Compare again"
        tone="primary"
        action={matchAgain}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          close();
          notify('The lines are being compared. Reload the page in a minute.');
        }}
      >
        <input type="hidden" name="statementId" value={statementId} />
      </ConfirmDialog>
    </>
  );
}
