'use client';

import { useState } from 'react';
import Button from '@mui/material/Button';
import { AskRequestDialog, type AskedAccount } from './ask-request-dialog';

/** Asks to lift one legal hold, where this person can ask now. */
export function LiftHoldButton({
  account,
  hold,
  contextOrganisationId,
}: {
  account: AskedAccount;
  hold: { id: string; reference: string; about: string };
  contextOrganisationId: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="small"
        aria-label={`Lift legal hold ${hold.reference}`}
        onClick={() => {
          setOpen(true);
        }}
      >
        Lift
      </Button>
      <AskRequestDialog
        account={account}
        kind={open ? 'RELEASE_HOLD' : null}
        hold={hold}
        onClose={() => {
          setOpen(false);
        }}
        contextOrganisationId={contextOrganisationId}
      />
    </>
  );
}
