'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import {
  approveRemittance,
  rejectRemittance,
  resumeCrediting,
  withdrawRemittance,
} from '../remittance-actions';
import { joinPaymentPath, type RemittanceAct } from '../remittance-rules';

/** The header actions of an employer's file. */
export function RemittanceActions({
  cycleId,
  remittanceId,
  subject,
  outcome,
  acts,
  contextOrganisationId,
}: {
  cycleId: string;
  remittanceId: string;
  /** Such as "Greenfield County, December 2026". */
  subject: string;
  /** What an approval does, such as "KES 500.00 stays unpaid for 1 person". */
  outcome: string;
  acts: readonly RemittanceAct[];
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState<RemittanceAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const succeed = (message: string) => () => {
    close();
    notify(message);
  };
  const opens = (id: RemittanceAct, label: string, danger = false): HeaderAction => ({
    ...{ id, label, danger },
    onSelect: () => {
      setOpen(id);
    },
  });
  const actions: Record<RemittanceAct, HeaderAction> = {
    join: {
      id: 'join',
      label: 'Join to their payment',
      href: joinPaymentPath(cycleId, remittanceId),
    },
    approve: opens('approve', 'Approve and credit'),
    reject: opens('reject', 'Reject', true),
    withdraw: opens('withdraw', 'Withdraw', true),
    resume: opens('resume', 'Go on crediting'),
  };
  const primary = acts.find((act) => act === 'join' || act === 'approve');
  const [secondary, ...more] = acts.filter((act) => act !== primary).map((act) => actions[act]);
  const idField = <input type="hidden" name="remittanceId" value={remittanceId} />;
  const dialog = { contextOrganisationId, onClose: close };
  return (
    <>
      <HeaderActions
        subject={subject}
        primary={primary === undefined ? null : actions[primary]}
        secondary={secondary}
        more={more}
      />
      <ConfirmDialog
        {...dialog}
        open={open === 'approve'}
        title="Approve and credit?"
        description={`${outcome}. Everybody else is credited in the background as soon as you approve.`}
        confirmLabel="Approve and credit"
        action={approveRemittance}
        onSuccess={succeed('Approved. The members are being credited')}
      >
        {idField}
      </ConfirmDialog>
      <ReasonDialog
        {...dialog}
        open={open === 'reject'}
        title="Reject who stays unpaid?"
        description="Nobody is credited, and the file is deleted. To start again, somebody imports it once more. The person who submitted it sees your reason."
        confirmLabel="Reject"
        reason="required"
        tone="error"
        action={rejectRemittance}
        onSuccess={succeed('Rejected')}
        fields={() => idField}
      />
      <ConfirmDialog
        {...dialog}
        open={open === 'withdraw'}
        title="Withdraw this file?"
        description="Nobody is credited, and the file is deleted. Another one can be imported for the month afterwards."
        confirmLabel="Withdraw"
        tone="error"
        action={withdrawRemittance}
        onSuccess={succeed('File withdrawn')}
      >
        {idField}
      </ConfirmDialog>
      <ConfirmDialog
        {...dialog}
        open={open === 'resume'}
        title="Go on crediting?"
        description="Do this only when the count of credited people has stopped, for example because the business day closed. It goes on where it stopped, and nobody is credited twice."
        confirmLabel="Go on crediting"
        action={resumeCrediting}
        onSuccess={succeed('Crediting goes on')}
      >
        {idField}
      </ConfirmDialog>
    </>
  );
}
