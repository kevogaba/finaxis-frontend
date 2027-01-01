'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { submitApplication, withdrawApplication } from '../application-actions';

/** What can be done with an application from its heading: send a draft for review, decide on it, or end
 * it. */
export function ApplicationActsBar({
  applicationId,
  rowVersion,
  decide,
  submit,
  withdraw,
  contextOrganisationId,
}: {
  applicationId: string;
  rowVersion: number;
  /** What a person who can decide on it now opens. */
  decide: { label: string; href: string } | null;
  submit: boolean;
  withdraw: boolean;
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState<'submit' | 'withdraw' | null>(null);
  const close = () => {
    setOpen(null);
  };
  const ids = (
    <>
      <input type="hidden" name="applicationId" value={applicationId} />
      <input type="hidden" name="rowVersion" value={rowVersion} />
    </>
  );
  const done = (said: string) => () => {
    close();
    notify(said);
  };
  return (
    <>
      <HeaderActions
        subject="this application"
        primary={
          decide
            ? { id: 'decide', ...decide }
            : submit
              ? {
                  id: 'submit',
                  label: 'Send for review',
                  onSelect: () => {
                    setOpen('submit');
                  },
                }
              : null
        }
        more={
          withdraw
            ? [
                {
                  id: 'withdraw',
                  label: 'Withdraw',
                  danger: true,
                  onSelect: () => {
                    setOpen('withdraw');
                  },
                },
              ]
            : []
        }
      />
      <ConfirmDialog
        open={open === 'submit'}
        title="Send this application for review?"
        description="It goes to the people who decide, in the order the product asks for. You can't change it after that, and you can't be one of the people who decide on it."
        confirmLabel="Send for review"
        action={submitApplication}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={done('Application sent for review')}
      >
        {ids}
      </ConfirmDialog>
      <ReasonDialog
        open={open === 'withdraw'}
        title="Withdraw this application?"
        description="It ends here. If the member still wants a loan later, a new application has to be written."
        confirmLabel="Withdraw"
        reason="required"
        reasonLabel="Why it is withdrawn"
        tone="error"
        action={withdrawApplication}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={done('Application withdrawn')}
        fields={() => ids}
      />
    </>
  );
}
