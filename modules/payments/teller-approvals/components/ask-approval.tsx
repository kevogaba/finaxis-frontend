'use client';

import { useState } from 'react';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { askToTakeCash } from '../teller-approval-actions';

/** Shown once the platform says that an amount is above the teller's own limit: asking a colleague
 * for this one payment. */
export function AskApproval({
  sessionId,
  memberId,
  currencyCode,
  amount,
  what,
  contextOrganisationId,
}: {
  sessionId: string;
  memberId: string;
  currencyCode: string;
  amount: string;
  /** Such as "KES 600,000.00 from Amina Yusuf · GF-000001". */
  what: string;
  contextOrganisationId: string;
}) {
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <Box sx={{ px: 4.5, pt: 4.5, maxWidth: 640 }}>
      <Alert
        severity="info"
        action={
          <Button
            color="inherit"
            onClick={() => {
              setOpen(true);
            }}
          >
            Ask for approval
          </Button>
        }
      >
        <AlertTitle>This needs an approval</AlertTitle>
        It is above your limit. A colleague whose limit covers it can approve it for you.
      </Alert>
      <ConfirmDialog
        open={open}
        title="Ask for approval?"
        description={`${what}. Once a colleague approves, it waits for you under My till. It is good once, today, for exactly this member and amount. Keep the cash apart until then.`}
        confirmLabel="Ask for approval"
        action={askToTakeCash}
        onClose={close}
        onSuccess={close}
        contextOrganisationId={contextOrganisationId}
      >
        <input type="hidden" name="sessionId" value={sessionId} />
        <input type="hidden" name="memberId" value={memberId} />
        <input type="hidden" name="currencyCode" value={currencyCode} />
        <input type="hidden" name="amount" value={amount} />
      </ConfirmDialog>
    </Box>
  );
}
