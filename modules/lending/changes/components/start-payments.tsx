'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import NextLink from '@/components/navigation/next-link';
import { offerPath } from '../../agreements/agreement-rules';
import { startPayments } from '../change-actions';

const LABEL = 'Start the new payments';

/** Puts the new payments in place. It is asked once more, because it can't be taken back. */
export function StartPayments({
  applicationId,
  rowVersion,
  contextOrganisationId,
}: {
  applicationId: string;
  rowVersion: number;
  contextOrganisationId: string;
}) {
  const [asking, setAsking] = useState(false);
  const close = () => {
    setAsking(false);
  };
  return (
    <>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={offerPath(applicationId)} variant="outlined">
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={() => {
            setAsking(true);
          }}
        >
          {LABEL}
        </Button>
      </Box>
      <ConfirmDialog
        open={asking}
        title="Start the new payments today?"
        description="The loan is repaid this way from today, and this can't be undone. No money moves."
        confirmLabel="Start them"
        action={startPayments}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={close}
      >
        <input type="hidden" name="applicationId" value={applicationId} />
        <input type="hidden" name="rowVersion" value={rowVersion} />
      </ConfirmDialog>
    </>
  );
}
