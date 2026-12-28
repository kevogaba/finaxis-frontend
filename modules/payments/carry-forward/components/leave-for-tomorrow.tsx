'use client';

import { useState } from 'react';
import Button from '@mui/material/Button';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { leaveForTomorrow } from '../carry-actions';
import type { CarriedSubject } from '../carry-contract';

/** Lets today end without one thing, with the reason. */
export function LeaveForTomorrow({
  subject,
  name,
  contextOrganisationId,
}: {
  subject: CarriedSubject;
  /** What it is, such as "The statement of Main bank account". */
  name: string;
  contextOrganisationId: string;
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
        size="small"
        aria-label={`Leave for tomorrow: ${name}`}
        onClick={() => {
          setOpen(true);
        }}
      >
        Leave for tomorrow
      </Button>
      <ReasonDialog
        open={open}
        title="Leave it for tomorrow?"
        description={`${name}. Today may then end without it. It counts for today only: tomorrow it is asked again.`}
        confirmLabel="Leave for tomorrow"
        reason="required"
        reasonLabel="Why isn’t it done today?"
        action={leaveForTomorrow}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          close();
          notify('Left for tomorrow');
        }}
        fields={() => (
          <>
            <input type="hidden" name="kind" value={subject.kind} />
            <input type="hidden" name="id" value={subject.id} />
          </>
        )}
      />
    </>
  );
}
