'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { approveOffset } from '@/modules/lending/offsets/offset-actions';
import type { ProposalAct } from '@/modules/payments/proposal-acts';
import type { DepositFamily } from '../../families';
import { rejectOffset, withdrawOffset } from '../leaving-actions';

const LABELS: Record<ProposalAct, string> = {
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Take back',
};

/** The decisions on a request to pay a loan. Approving pays the loan in the same step. */
export function OffsetActions({
  family,
  offsetId,
  accountNumber,
  loanId,
  effect,
  acts,
  contextOrganisationId,
}: {
  family: DepositFamily;
  offsetId: string;
  accountNumber: string;
  loanId: string;
  /** What approving does, with the amount in it. */
  effect: string;
  acts: readonly ProposalAct[];
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState<ProposalAct | null>(null);
  const items = acts.map((id) => ({
    id,
    label: LABELS[id],
    onSelect: () => {
      setOpen(id);
    },
  }));
  const approve = items.find(({ id }) => id === 'approve');
  const shared = (message: string) => ({
    contextOrganisationId,
    onClose: () => {
      setOpen(null);
    },
    onSuccess: () => {
      setOpen(null);
      notify(message);
    },
  });
  const target = (
    <>
      <input type="hidden" name="family" value={family} />
      <input type="hidden" name="id" value={offsetId} />
    </>
  );
  return (
    <>
      <HeaderActions
        subject={`the request about ${accountNumber}`}
        primary={approve}
        secondary={items.find((item) => item !== approve)}
      />
      <ConfirmDialog
        {...shared('Loan paid from the account')}
        open={open === 'approve'}
        title="Pay the loan from this account?"
        description={effect}
        confirmLabel="Approve and pay"
        action={approveOffset}
      >
        <input type="hidden" name="loanId" value={loanId} />
        <input type="hidden" name="offsetId" value={offsetId} />
      </ConfirmDialog>
      <ReasonDialog
        {...shared('Request rejected')}
        open={open === 'reject'}
        title="Reject this request?"
        description="The loan and the account stay as they are. The reason is kept with the request."
        confirmLabel="Reject"
        reason="required"
        reasonLabel="Reason for rejecting"
        tone="error"
        action={rejectOffset}
        fields={() => target}
      />
      <ConfirmDialog
        {...shared('Request taken back')}
        open={open === 'withdraw'}
        title="Take this request back?"
        description="The loan and the account stay as they are. It can be asked again from the loan."
        confirmLabel="Take it back"
        action={withdrawOffset}
      >
        {target}
      </ConfirmDialog>
    </>
  );
}
