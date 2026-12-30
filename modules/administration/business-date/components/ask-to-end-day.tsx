'use client';

import { useState } from 'react';
import Button from '@mui/material/Button';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { askToEndDay } from '../override-actions';

/** Asks a colleague to let the day end with things unfinished. */
export function AskToEndDay({
  unfinished,
  contextOrganisationId,
}: {
  /** What is left, in words. */
  unfinished: string;
  contextOrganisationId?: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <Button
        variant="outlined"
        onClick={() => {
          setOpen(true);
        }}
      >
        End the day anyway
      </Button>
      <ReasonDialog
        open={open}
        title="Ask to end the day anyway?"
        description="A colleague who may authorise it sees your reason and decides. It covers today and these things only."
        notice={unfinished}
        confirmLabel="Ask"
        reason="required"
        reasonLabel="Why can’t these wait to be done?"
        action={askToEndDay}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          close();
          notify('Request sent');
        }}
      />
    </>
  );
}
