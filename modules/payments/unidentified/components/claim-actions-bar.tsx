'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ProposalAct } from '../../proposal-acts';
import { approveClaim, rejectClaim, withdrawClaim } from '../unidentified-actions';

const LABELS: Record<ProposalAct, string> = {
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Withdraw',
};

/** Deciding what somebody said unidentified money is, in the record's header. */
export function ClaimActions({
  claimId,
  subject,
  effect,
  acts,
  contextOrganisationId,
}: {
  claimId: string;
  /** Such as "KES 7,500.00". */
  subject: string;
  /** What an approval does, in a sentence or two. */
  effect: string;
  acts: readonly ProposalAct[];
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState<ProposalAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const succeed = (message: string) => () => {
    close();
    notify(message);
  };
  const items = acts.map((id): HeaderAction => ({
    id,
    label: LABELS[id],
    onSelect: () => {
      setOpen(id);
    },
  }));
  const primary = items.find(({ id }) => id === 'approve');
  const [secondary, ...more] = items.filter((item) => item !== primary);
  const dialog = { contextOrganisationId, onClose: close };
  const idField = <input type="hidden" name="claimId" value={claimId} />;
  return (
    <>
      <HeaderActions subject={subject} primary={primary} secondary={secondary} more={more} />
      <ConfirmDialog
        {...dialog}
        open={open === 'approve'}
        title={`Settle ${subject}?`}
        description={effect}
        confirmLabel={LABELS.approve}
        tone="primary"
        action={approveClaim}
        onSuccess={succeed('Money settled')}
      >
        {idField}
      </ConfirmDialog>
      <ReasonDialog
        {...dialog}
        open={open === 'reject'}
        title="Reject this answer?"
        description="The money stays unidentified. Whoever gave the answer sees your reason."
        confirmLabel={LABELS.reject}
        reason="required"
        reasonLabel="Reason for rejecting"
        tone="error"
        action={rejectClaim}
        onSuccess={succeed('Answer rejected')}
        fields={() => idField}
      />
      <ConfirmDialog
        {...dialog}
        open={open === 'withdraw'}
        title="Withdraw this answer?"
        description="The money stays unidentified. You can give another answer."
        confirmLabel={LABELS.withdraw}
        tone="error"
        action={withdrawClaim}
        onSuccess={succeed('Answer withdrawn')}
      >
        {idField}
      </ConfirmDialog>
    </>
  );
}
