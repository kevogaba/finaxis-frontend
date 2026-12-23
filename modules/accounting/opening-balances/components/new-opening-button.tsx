'use client';

import { useState } from 'react';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { createOpeningBatchAction } from '../opening-actions';
import { OpeningDetailFields } from './opening-detail-fields';

/** New opening balances: the date and description, then the record, where the lines are added. */
export function NewOpeningButton({ contextOrganisationId }: { contextOrganisationId?: string }) {
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <HeaderActions
        subject="opening balances"
        primary={{
          id: 'new',
          label: 'New opening balances',
          onSelect: () => {
            setOpen(true);
          },
        }}
      />
      <ReasonDialog
        open={open}
        title="New opening balances"
        description="This creates a draft. You add the lines next, and someone else approves them before they post."
        confirmLabel="Create draft"
        reason="none"
        fields={(fieldErrors) => <OpeningDetailFields fieldErrors={fieldErrors} initial={null} />}
        action={createOpeningBatchAction}
        onClose={close}
        onSuccess={close}
        contextOrganisationId={contextOrganisationId}
      />
    </>
  );
}
