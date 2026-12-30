'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ProposalAct } from '@/modules/payments/proposal-acts';
import type { DepositFamily } from '../../families';
import {
  approveDepositRequest,
  rejectDepositRequest,
  withdrawDepositRequest,
} from '../deposit-request-actions';
import type { RequestKind } from '../deposit-request-contract';
import { REQUEST_WORDS } from '../deposit-request-rules';

const LABELS: Record<ProposalAct, string> = {
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Take back',
};

/** The decisions on a request that waits. */
export function DepositRequestActions({
  family,
  requestId,
  kind,
  accountNumber,
  acts,
  contextOrganisationId,
}: {
  family: DepositFamily;
  requestId: string;
  kind: RequestKind;
  accountNumber: string;
  acts: readonly ProposalAct[];
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState<ProposalAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const done = (message: string) => () => {
    close();
    notify(message);
  };
  const items = acts.map((id) => ({
    id,
    label: LABELS[id],
    onSelect: () => {
      setOpen(id);
    },
  }));
  const approve = items.find(({ id }) => id === 'approve');
  const shared = { contextOrganisationId, onClose: close };
  const target = (
    <>
      <input type="hidden" name="family" value={family} />
      <input type="hidden" name="requestId" value={requestId} />
    </>
  );
  const words = REQUEST_WORDS[kind];
  return (
    <>
      <HeaderActions
        subject={`the request about ${accountNumber}`}
        primary={approve}
        secondary={items.find((item) => item !== approve)}
      />
      <ConfirmDialog
        {...shared}
        open={open === 'approve'}
        title="Approve this request?"
        description={`${words.label}, ${accountNumber}. ${words.approving}`}
        confirmLabel={LABELS.approve}
        action={approveDepositRequest}
        onSuccess={done(words.done)}
      >
        {target}
      </ConfirmDialog>
      <ReasonDialog
        {...shared}
        open={open === 'reject'}
        title="Reject this request?"
        description="Nothing changes on the account. The reason is kept with the request."
        confirmLabel={LABELS.reject}
        reason="required"
        reasonLabel="Reason for rejecting"
        tone="error"
        action={rejectDepositRequest}
        onSuccess={done('Request rejected')}
        fields={() => target}
      />
      <ConfirmDialog
        {...shared}
        open={open === 'withdraw'}
        title="Take this request back?"
        description="It is closed without changing anything. You can ask again."
        confirmLabel="Take it back"
        action={withdrawDepositRequest}
        onSuccess={done('Request taken back')}
      >
        {target}
      </ConfirmDialog>
    </>
  );
}
