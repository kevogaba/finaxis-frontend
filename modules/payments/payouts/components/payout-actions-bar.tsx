'use client';

import { useState } from 'react';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import {
  approvePayout,
  cancelPayout,
  choosePayoutChannel,
  confirmPayout,
  failPayout,
} from '../payout-actions';
import { FAILURE_CODES, PAYOUT_CHANNELS, type PayoutChannel } from '../payout-contract';
import { FAILURE_LABELS, PAYOUT_CHANNEL_LABELS, type PayoutAct } from '../payout-rules';

const LABELS: Record<PayoutAct, string> = {
  approve: 'Approve',
  channel: 'Choose how to pay',
  cancel: 'Cancel this payout',
  confirm: 'It was paid',
  fail: 'It failed',
};

/** What can be done to a payout now, in the record's header. */
export function PayoutActions({
  payoutId,
  rowVersion,
  channel,
  subject,
  acts,
  payHref,
  contextOrganisationId,
}: {
  payoutId: string;
  rowVersion: number;
  channel: PayoutChannel;
  /** Such as "KES 5,120.00 to Halima Sample". */
  subject: string;
  /** What is open to the caller now (`payoutActs`). */
  acts: readonly PayoutAct[];
  /** Where the caller pays it now: in cash from their own till, or with a cheque. */
  payHref?: string;
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState<PayoutAct | null>(null);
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
    danger: id === 'cancel' || id === 'fail',
    onSelect: () => {
      setOpen(id);
    },
  }));
  const primary: HeaderAction | undefined = payHref
    ? {
        id: 'pay',
        label: channel === 'CHEQUE' ? 'Write a cheque' : 'Pay it at my till',
        href: payHref,
      }
    : items.find(({ id }) => id === 'approve' || id === 'confirm');
  const [secondary, ...more] = items.filter((item) => item !== primary);
  const dialog = { contextOrganisationId, onClose: close };
  const idField = <input type="hidden" name="payoutId" value={payoutId} />;
  return (
    <>
      <HeaderActions subject={subject} primary={primary} secondary={secondary} more={more} />
      <ConfirmDialog
        {...dialog}
        open={open === 'approve'}
        title="Approve this payout?"
        description={`${subject}, ${
          channel === 'CASH' ? 'in cash. A teller can pay it once you approve' : 'by cheque'
        }.`}
        confirmLabel={LABELS.approve}
        tone="primary"
        action={approvePayout}
        onSuccess={succeed('Payout approved')}
      >
        {idField}
      </ConfirmDialog>
      <ReasonDialog
        {...dialog}
        open={open === 'channel'}
        title="How is the member paid?"
        description={`${subject}. By bank or mobile money it goes out in a payment file, to the member’s approved account.`}
        confirmLabel="Save"
        reason="none"
        action={choosePayoutChannel}
        onSuccess={succeed('Way of paying saved')}
        fields={(errors) => (
          <>
            {idField}
            <input type="hidden" name="rowVersion" value={rowVersion} />
            <TextField
              select
              name="channel"
              label="Paid by"
              required
              defaultValue={channel}
              error={Boolean(errors.channel)}
              helperText={errors.channel}
            >
              {PAYOUT_CHANNELS.map((value) => (
                <MenuItem key={value} value={value}>
                  {PAYOUT_CHANNEL_LABELS[value]}
                </MenuItem>
              ))}
            </TextField>
          </>
        )}
      />
      <ReasonDialog
        {...dialog}
        open={open === 'cancel'}
        title="Cancel this payout?"
        description={`${subject}. Nothing is paid, and the member is owed the money again.`}
        confirmLabel={LABELS.cancel}
        reason="required"
        tone="error"
        action={cancelPayout}
        onSuccess={succeed('Payout cancelled')}
        fields={() => idField}
      />
      <ReasonDialog
        {...dialog}
        open={open === 'confirm'}
        title="Did the member get the money?"
        description={`${subject}. Check the statement first. This can’t be taken back here.`}
        confirmLabel={LABELS.confirm}
        reason="none"
        action={confirmPayout}
        onSuccess={succeed('Payout marked as paid')}
        fields={(errors) => (
          <>
            {idField}
            <TextField
              name="externalReference"
              label="Their reference (optional)"
              slotProps={{ htmlInput: { maxLength: 100 } }}
              error={Boolean(errors.externalReference)}
              helperText={
                errors.externalReference ?? 'As the bank or the mobile money service gave it.'
              }
            />
          </>
        )}
      />
      <ReasonDialog
        {...dialog}
        open={open === 'fail'}
        title="Did this payout fail?"
        description={`${subject}. What was booked when it was sent is undone, and the member is owed the money again.`}
        confirmLabel={LABELS.fail}
        reason="none"
        tone="error"
        action={failPayout}
        onSuccess={succeed('Payout marked as failed')}
        fields={(errors) => (
          <>
            {idField}
            <TextField
              select
              name="failureCode"
              label="Why it failed"
              required
              defaultValue=""
              error={Boolean(errors.failureCode)}
              helperText={errors.failureCode}
            >
              {FAILURE_CODES.map((code) => (
                <MenuItem key={code} value={code}>
                  {FAILURE_LABELS[code]}
                </MenuItem>
              ))}
            </TextField>
          </>
        )}
      />
    </>
  );
}
