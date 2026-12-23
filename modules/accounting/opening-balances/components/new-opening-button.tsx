'use client';

import { useState } from 'react';
import Button from '@mui/material/Button';
import AddOutlined from '@mui/icons-material/AddOutlined';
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
      <Button
        variant="contained"
        startIcon={<AddOutlined />}
        onClick={() => {
          setOpen(true);
        }}
      >
        New opening balances
      </Button>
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
