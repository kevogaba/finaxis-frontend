'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { approveSwitchOff, rejectSwitchOff, withdrawSwitchOff } from '../switch-request-actions';
import type { SwitchRequestAct } from '../switch-request-rules';

const LABELS: Record<SwitchRequestAct, string> = {
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Withdraw request',
};

/** The decisions on a request to turn a second-person check off. */
export function SwitchRequestActionsBar({
  requestId,
  check,
  acts,
  contextOrganisationId,
}: {
  requestId: string;
  /** The check's name. */
  check: string;
  /** What is open to this person now (`switchRequestActs`). */
  acts: readonly SwitchRequestAct[];
  contextOrganisationId?: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState<SwitchRequestAct | null>(null);
  const item = (id: SwitchRequestAct) =>
    acts.includes(id)
      ? {
          id,
          label: LABELS[id],
          onSelect: () => {
            setOpen(id);
          },
        }
      : undefined;
  const dialog = (id: SwitchRequestAct, done: string) => ({
    open: open === id,
    confirmLabel: LABELS[id],
    contextOrganisationId,
    onClose: () => {
      setOpen(null);
    },
    onSuccess: () => {
      setOpen(null);
      notify(done, 'success');
    },
  });
  const id = <input type="hidden" name="requestId" value={requestId} />;

  return (
    <>
      <HeaderActions
        subject={check}
        primary={item('approve')}
        secondary={item('reject') ?? item('withdraw')}
      />
      <ConfirmDialog
        {...dialog('approve', 'Check turned off')}
        title="Turn this check off?"
        description={`${check}. It is off as soon as you approve, and one person can then do both parts.`}
        tone="primary"
        action={approveSwitchOff}
      >
        {id}
      </ConfirmDialog>
      <ReasonDialog
        {...dialog('reject', 'Request rejected')}
        title="Reject this request?"
        description="The check stays on. The reason is kept with the request."
        reason="required"
        tone="error"
        action={rejectSwitchOff}
        fields={() => id}
      />
      <ConfirmDialog
        {...dialog('withdraw', 'Request withdrawn')}
        title="Withdraw your request?"
        description="The check stays on. You can ask again."
        tone="error"
        action={withdrawSwitchOff}
      >
        {id}
      </ConfirmDialog>
    </>
  );
}
