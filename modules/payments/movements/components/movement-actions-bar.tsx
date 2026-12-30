'use client';

import { useState } from 'react';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { SelectOption } from '@/lib/countries';
import {
  approveMovement,
  cancelMovement,
  receiveMovement,
  rejectMovement,
  sendMovement,
  withdrawMovement,
} from '../movement-actions';
import { REFERENCE_MAX } from '../movement-form';
import type { MovementAct } from '../movement-rules';

const LABELS: Record<MovementAct, string> = {
  send: 'It was sent',
  receive: 'It arrived',
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Withdraw',
  cancel: 'Call off',
};
const PRIMARY: readonly MovementAct[] = ['send', 'receive', 'approve'];
const DANGER: readonly MovementAct[] = ['reject', 'withdraw', 'cancel'];

interface MovementActionsProps {
  movementId: string;
  /** Such as "KES 50,000.00 from Main vault to Main bank account". */
  subject: string;
  currencyCode: string;
  acts: readonly MovementAct[];
  sent: boolean;
  fromVault: boolean;
  /** The lines of its statement that may show it; `null` when it goes to a vault, which counts it. */
  arrivals: readonly SelectOption[] | null;
  contextOrganisationId: string;
}

/** The movement record's header actions. */
export function MovementActions({
  movementId,
  subject,
  currencyCode,
  acts,
  sent,
  fromVault,
  arrivals,
  contextOrganisationId,
}: MovementActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<MovementAct | null>(null);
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
    danger: DANGER.includes(id),
    onSelect: () => {
      setOpen(id);
    },
  }));
  const primary = items.find(({ id }) => PRIMARY.some((act) => act === id));
  const [secondary, ...more] = items.filter((item) => item !== primary);
  const idField = <input type="hidden" name="movementId" value={movementId} />;
  const dialog = { contextOrganisationId, onClose: close };
  return (
    <>
      <HeaderActions subject={subject} primary={primary} secondary={secondary} more={more} />
      <ReasonDialog
        {...dialog}
        open={open === 'send'}
        title="Did the money leave?"
        description={
          fromVault
            ? `${subject}. The cash leaves the vault now. It is on its way until its arrival is confirmed.`
            : `${subject}. This only records it: the bank or the provider is told by you, not by Finaxis. It is on its way until its arrival is confirmed.`
        }
        confirmLabel={LABELS.send}
        reason="none"
        action={sendMovement}
        onSuccess={succeed('Recorded as sent')}
        fields={(errors) => (
          <>
            {idField}
            <TextField
              name="reference"
              label="Bank's reference"
              autoComplete="off"
              error={Boolean(errors.reference)}
              helperText={
                errors.reference ??
                'Optional. With it, the statement can be matched to this by itself.'
              }
              slotProps={{ htmlInput: { maxLength: REFERENCE_MAX } }}
            />
          </>
        )}
      />
      <ReasonDialog
        {...dialog}
        open={open === 'receive'}
        title="Did all of it arrive?"
        description={
          arrivals === null
            ? "Count it first. It must be exactly what was sent: if it isn't, count again or have a supervisor call it off."
            : `${subject}. Choose the line of the statement that shows it.`
        }
        confirmLabel={LABELS.receive}
        reason="none"
        action={receiveMovement}
        onSuccess={succeed('Arrival confirmed')}
        fields={(errors) => (
          <>
            {idField}
            <input type="hidden" name="currencyCode" value={currencyCode} />
            {arrivals === null ? (
              <TextField
                name="countedAmount"
                label={`Counted (${currencyCode})`}
                required
                autoComplete="off"
                error={Boolean(errors.countedAmount)}
                helperText={errors.countedAmount}
                slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 24 } }}
              />
            ) : (
              <TextField
                select
                name="statementLineId"
                label="Line of the statement"
                required
                defaultValue={arrivals.length === 1 ? arrivals[0]?.value : ''}
                error={Boolean(errors.statementLineId)}
                helperText={
                  errors.statementLineId ?? 'Lines of this amount that nothing explains yet.'
                }
              >
                {arrivals.map(({ value, label }) => (
                  <MenuItem key={value} value={value}>
                    {label}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </>
        )}
      />
      <ConfirmDialog
        {...dialog}
        open={open === 'approve'}
        title="Approve this movement?"
        description={`${subject}. Nothing moves yet: it may then be sent.`}
        confirmLabel={LABELS.approve}
        tone="primary"
        action={approveMovement}
        onSuccess={succeed('Movement approved')}
      >
        {idField}
      </ConfirmDialog>
      <ConfirmDialog
        {...dialog}
        open={open === 'withdraw'}
        title="Withdraw this request?"
        description="The money stays where it is. You can ask again."
        confirmLabel={LABELS.withdraw}
        tone="error"
        action={withdrawMovement}
        onSuccess={succeed('Request withdrawn')}
      >
        {idField}
      </ConfirmDialog>
      <ReasonDialog
        {...dialog}
        open={open === 'reject'}
        title="Reject this movement?"
        description="The money stays where it is. The person who asked sees your reason."
        confirmLabel={LABELS.reject}
        reason="required"
        tone="error"
        action={rejectMovement}
        onSuccess={succeed('Movement rejected')}
        fields={() => idField}
      />
      <ReasonDialog
        {...dialog}
        open={open === 'cancel'}
        title="Call this movement off?"
        description={
          sent
            ? 'Only if the money is back where it left. It is booked back there now, and the reason is kept on the record. Whoever sent it can’t call it off.'
            : 'It was approved but not sent yet. The money stays where it is, and the reason is kept on the record.'
        }
        confirmLabel={LABELS.cancel}
        reason="required"
        tone="error"
        action={cancelMovement}
        onSuccess={succeed('Movement called off')}
        fields={() => idField}
      />
    </>
  );
}
