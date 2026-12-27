'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { approveDifference, closeTill, reopenDay } from '../till-actions';
import { tillPath, type TillAct } from '../till-rules';

const LABELS: Record<TillAct, string> = {
  approve: 'Approve the difference',
  reopen: 'Reopen the day',
  edit: 'Edit',
  close: 'Close for good',
};

interface TillActionsProps {
  tillId: string;
  subject: string;
  /** What is open to the caller now (`tillActs`). */
  acts: readonly TillAct[];
  /** The till's newest day, which a difference and a reopening are about. */
  sessionId: string | null;
  /** The difference in words, as in "Short by KES 100.00". */
  difference: string | null;
  contextOrganisationId: string;
}

/** The record's header actions: what a supervisor does to a day, and changes to the till itself. */
export function TillActions({
  tillId,
  subject,
  acts,
  sessionId,
  difference,
  contextOrganisationId,
}: TillActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<TillAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const succeed = (message: string) => () => {
    close();
    notify(message);
  };
  const items = acts.map((id): HeaderAction =>
    id === 'edit'
      ? { id, label: LABELS[id], href: `${tillPath(tillId)}/edit` }
      : {
          id,
          label: LABELS[id],
          danger: id === 'close',
          onSelect: () => {
            setOpen(id);
          },
        },
  );
  const primary = items.find(({ id }) => id === 'approve');
  const [secondary, ...more] = items.filter((item) => item !== primary);
  const sessionField = <input type="hidden" name="sessionId" value={sessionId ?? ''} />;

  return (
    <>
      <HeaderActions subject={subject} primary={primary} secondary={secondary} more={more} />
      <ConfirmDialog
        open={open === 'approve'}
        title="Approve the difference?"
        description={`${difference ?? 'The difference'} is booked to the accounts, and the till then holds what was counted. This can't be undone here.`}
        confirmLabel={LABELS.approve}
        tone="primary"
        action={approveDifference}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={succeed('Difference approved')}
      >
        {sessionField}
      </ConfirmDialog>
      <ConfirmDialog
        open={open === 'close'}
        title="Close this till for good?"
        description="Nobody can open it again, and its code can't be used for another till. Its earlier days stay on the record."
        confirmLabel={LABELS.close}
        tone="error"
        action={closeTill}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={succeed('Till closed')}
      >
        <input type="hidden" name="tillId" value={tillId} />
      </ConfirmDialog>
      <ReasonDialog
        open={open === 'reopen'}
        title="Reopen the day?"
        description="The person who held the till can take and pay cash again, and counts it once more before closing. The reason is kept on the record."
        confirmLabel={LABELS.reopen}
        reason="required"
        reasonLabel="Reason for reopening"
        action={reopenDay}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={succeed('Day reopened')}
        fields={() => sessionField}
      />
    </>
  );
}
