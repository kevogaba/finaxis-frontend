'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ProposalAct } from '@/modules/payments/proposal-acts';
import type { DepositFamily } from '../../families';
import { rejectOffset, withdrawOffset } from '../leaving-actions';

/** Rejects a request to pay a loan, or takes it back. It is approved where the loan is. */
export function OffsetActions({
  family,
  offsetId,
  accountNumber,
  acts,
  contextOrganisationId,
}: {
  family: DepositFamily;
  offsetId: string;
  accountNumber: string;
  acts: readonly ProposalAct[];
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState<ProposalAct | null>(null);
  const [item] = acts.map((id) => ({
    id,
    label: id === 'reject' ? 'Reject' : 'Take back',
    onSelect: () => {
      setOpen(id);
    },
  }));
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
      <HeaderActions subject={`the request about ${accountNumber}`} secondary={item} />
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
