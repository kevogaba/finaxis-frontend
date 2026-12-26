'use client';

import { useState } from 'react';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { submitApplication, withdrawApplication } from '../act-actions';
import type { ApplicationAct } from '../acts';

interface MemberActionsBarProps {
  member: { id: string; rowVersion: number; displayName: string };
  acts: readonly ApplicationAct[];
  /** The section of a draft its author goes to next. */
  next?: { id: string; label: string; href: string };
  dataRequestHref?: string;
  contextOrganisationId?: string;
}

/** The member record's header actions and their dialogs. */
export function MemberActionsBar({
  member,
  acts,
  next,
  dataRequestHref,
  contextOrganisationId,
}: MemberActionsBarProps) {
  const notify = useToast();
  const [open, setOpen] = useState<ApplicationAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const dialog = (act: ApplicationAct, done: string) => ({
    open: open === act,
    contextOrganisationId,
    fields: () => (
      <>
        <input type="hidden" name="memberId" value={member.id} />
        <input type="hidden" name="rowVersion" value={member.rowVersion} />
      </>
    ),
    onClose: close,
    onSuccess: () => {
      close();
      notify(done);
    },
  });
  return (
    <>
      <HeaderActions
        subject={member.displayName}
        primary={
          acts.includes('submit')
            ? {
                id: 'submit',
                label: 'Submit application',
                onSelect: () => {
                  setOpen('submit');
                },
              }
            : next
        }
        more={[
          ...(dataRequestHref
            ? [{ id: 'data-request', label: 'Record a data request', href: dataRequestHref }]
            : []),
          ...(acts.includes('withdraw')
            ? [
                {
                  id: 'withdraw',
                  label: 'Withdraw application',
                  danger: true,
                  onSelect: () => {
                    setOpen('withdraw');
                  },
                },
              ]
            : []),
        ]}
      />
      <ReasonDialog
        {...dialog('submit', 'Application submitted for checking')}
        title="Submit this application?"
        description="Somebody else checks it, and it can't be changed while they do. If something is wrong, they send it back to you."
        confirmLabel="Submit application"
        reason="none"
        action={submitApplication}
      />
      <ReasonDialog
        {...dialog('withdraw', 'Application withdrawn')}
        tone="error"
        title="Withdraw this application?"
        description="Use this when the applicant no longer wants to join. It can't be opened again: if they come back, start a new one."
        confirmLabel="Withdraw application"
        reason="required"
        action={withdrawApplication}
      />
    </>
  );
}
