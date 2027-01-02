'use client';

import { useState } from 'react';
import TextField from '@mui/material/TextField';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { approveInsiderEnd, cancelInsiderEnd, setInsiderEnd } from '../insider-actions';
import type { EndAct } from '../insider-rules';

const LABELS: Record<EndAct, string> = {
  set: 'Set an end date',
  approve: 'Approve the end date',
  cancel: 'Keep without an end',
};

interface InsiderEndActionsProps {
  id: string;
  subject: string;
  /** What is open to the caller now (`endActs`). */
  acts: readonly EndAct[];
  /** The last day that waits for approval, as people read it. */
  endsOn: string | null;
  contextOrganisationId: string;
}

/** What becomes of an approved entry: one person asks for its end, and another approves it. */
export function InsiderEndActions({
  id,
  subject,
  acts,
  endsOn,
  contextOrganisationId,
}: InsiderEndActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<EndAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const items = acts.map((act) => ({
    id: act,
    label: LABELS[act],
    onSelect: () => {
      setOpen(act);
    },
  }));
  const main = items.find((item) => item.id === 'approve');
  const shared = (act: EndAct, said: string) => ({
    open: open === act,
    confirmLabel: LABELS[act],
    contextOrganisationId,
    onClose: close,
    onSuccess: () => {
      close();
      notify(said);
    },
  });
  const idField = <input type="hidden" name="id" value={id} />;
  return (
    <>
      <HeaderActions
        subject={subject}
        primary={main}
        secondary={items.find((item) => item !== main)}
      />
      <ReasonDialog
        {...shared('set', 'End date sent for approval')}
        title="When do they stop being an insider?"
        description="They stay on the register until someone else approves this, and then until the end of that day."
        confirmLabel="Send for approval"
        action={setInsiderEnd}
        reason="none"
        fields={({ endsOn: problem }) => (
          <>
            {idField}
            <TextField
              name="endsOn"
              type="date"
              label="Last day"
              required
              fullWidth
              error={Boolean(problem)}
              helperText={problem ?? 'The business date or later, within a year.'}
              slotProps={{ inputLabel: { shrink: true } }}
            />
          </>
        )}
      />
      <ConfirmDialog
        {...shared('approve', 'End date approved')}
        title="Approve this end date?"
        description={`After ${endsOn ?? 'that day'} their loans follow the ordinary rules, and nothing stops them deciding on a relative's loan.`}
        action={approveInsiderEnd}
        tone="primary"
      >
        {idField}
      </ConfirmDialog>
      <ConfirmDialog
        {...shared('cancel', 'They stay on the register')}
        title="Keep this person on the register?"
        description="The end date that waits is dropped, and the entry goes on without one."
        action={cancelInsiderEnd}
        tone="primary"
      >
        {idField}
      </ConfirmDialog>
    </>
  );
}
