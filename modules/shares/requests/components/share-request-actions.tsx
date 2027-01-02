'use client';

import { useState } from 'react';
import TextField from '@mui/material/TextField';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { approveOffset } from '@/modules/lending/offsets/offset-actions';
import {
  approveShareReversal,
  approveShareTransfer,
  rejectShareRequest,
  withdrawShareRequest,
} from '../request-actions';
import type { RequestAct } from '../request-rules';

const LABELS: Record<RequestAct, string> = {
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Withdraw',
};

const NAMES = { transfer: 'transfer', reversal: 'reversal', offset: 'loan offset' } as const;

interface ShareRequestActionsProps {
  kind: keyof typeof NAMES;
  requestId: string;
  acts: readonly RequestAct[];
  /** What approving does, with the amount in it. */
  effect: string;
  /** The loan an offset pays. */
  loanId?: string;
  contextOrganisationId: string;
}

/** The decisions on a request that waits. A transfer's approval names the committee's minute. */
export function ShareRequestActions({
  kind,
  requestId,
  acts,
  effect,
  loanId,
  contextOrganisationId,
}: ShareRequestActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<RequestAct | null>(null);
  const name = NAMES[kind];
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
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="requestId" value={requestId} />
    </>
  );
  return (
    <>
      <HeaderActions
        subject={`this ${name}`}
        primary={approve}
        secondary={items.find((item) => item !== approve)}
      />
      {kind === 'transfer' && (
        <ReasonDialog
          {...shared}
          open={open === 'approve'}
          title="Approve this transfer?"
          description={`${effect} Copy these from the committee’s minutes.`}
          confirmLabel="Approve transfer"
          reason="none"
          action={approveShareTransfer}
          onSuccess={done('Transfer approved')}
          fields={(errors) => (
            <>
              {target}
              <TextField
                name="committeeMinuteReference"
                label="Minute reference"
                required
                error={Boolean(errors.committeeMinuteReference)}
                helperText={errors.committeeMinuteReference ?? 'Never write a person’s name here.'}
                slotProps={{ htmlInput: { maxLength: 200 } }}
              />
              <TextField
                type="date"
                name="committeeMetOn"
                label="Day the committee met"
                required
                error={Boolean(errors.committeeMetOn)}
                helperText={errors.committeeMetOn}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            </>
          )}
        />
      )}
      {kind === 'reversal' && (
        <ConfirmDialog
          {...shared}
          open={open === 'approve'}
          title="Approve this reversal?"
          description={effect}
          confirmLabel="Approve reversal"
          tone="error"
          action={approveShareReversal}
          onSuccess={done('Payment reversed')}
        >
          {target}
        </ConfirmDialog>
      )}
      {kind === 'offset' && (
        <ConfirmDialog
          {...shared}
          open={open === 'approve'}
          title="Pay the loan with these shares?"
          description={effect}
          confirmLabel="Approve and pay"
          action={approveOffset}
          onSuccess={done('Loan paid with shares')}
        >
          <input type="hidden" name="loanId" value={loanId} />
          <input type="hidden" name="offsetId" value={requestId} />
        </ConfirmDialog>
      )}
      <ReasonDialog
        {...shared}
        open={open === 'reject'}
        title={`Reject this ${name}?`}
        description="Nothing changes on the share account. The reason is kept with the request."
        confirmLabel={LABELS.reject}
        reason="required"
        reasonLabel="Reason for rejecting"
        tone="error"
        action={rejectShareRequest}
        onSuccess={done('Request rejected')}
        fields={() => target}
      />
      <ConfirmDialog
        {...shared}
        open={open === 'withdraw'}
        title={`Withdraw this ${name}?`}
        description="It is closed without changing anything. You can ask again."
        confirmLabel={LABELS.withdraw}
        tone="error"
        action={withdrawShareRequest}
        onSuccess={done('Request withdrawn')}
      >
        {target}
      </ConfirmDialog>
    </>
  );
}
