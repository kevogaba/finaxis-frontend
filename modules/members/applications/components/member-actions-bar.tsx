'use client';

import { useState } from 'react';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { completeChecks, submitApplication, withdrawApplication } from '../act-actions';
import type { ApplicationAct } from '../acts';

/** The act a stage waits for: the one filled button. */
const FORWARD: Partial<Record<ApplicationAct, string>> = {
  submit: 'Submit application',
  'complete-checks': 'Complete checks',
};

interface MemberActionsBarProps {
  member: { id: string; rowVersion: number; displayName: string };
  acts: readonly ApplicationAct[];
  /** Where the work goes on: a draft's next section, or the numbers to check. */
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
  const forward = acts.find((act) => FORWARD[act] !== undefined);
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
          forward
            ? {
                id: forward,
                label: FORWARD[forward] ?? '',
                onSelect: () => {
                  setOpen(forward);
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
        {...dialog('complete-checks', 'Checks completed')}
        title="Complete the identity checks?"
        description="Every number that a document proves is verified. The application then waits for somebody to decide on it."
        confirmLabel="Complete checks"
        reason="none"
        action={completeChecks}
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
