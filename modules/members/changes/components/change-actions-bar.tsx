'use client';

import { useState } from 'react';
import TextField from '@mui/material/TextField';
import { HeaderActions } from '@/components/data-display/header-actions';
import { PhoneField } from '@/components/data-display/phone-field';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { identifierTypeLabel } from '../../record/member-record-rules';
import { approveChange, rejectChange, withdrawChange } from '../change-actions';
import type { ChangeAct } from '../change-rules';

function PhoneAgain({ country, error }: { country: string; error?: string }) {
  const [value, setValue] = useState('');
  return (
    <>
      <input type="hidden" name="PHONE" value={value} />
      <PhoneField
        label={identifierTypeLabel('PHONE')}
        required
        country={country}
        value={value}
        onChange={setValue}
        error={Boolean(error)}
        helperText={error}
      />
    </>
  );
}

interface ChangeActionsBarProps {
  change: { id: string; memberId: string; rowVersion: number };
  /** Whose change it is, for the menu's name. */
  subject: string;
  acts: readonly ChangeAct[];
  /** The types of the numbers an approval writes, each of which is typed again. */
  numbers: readonly string[];
  /** The institution's country, or `''`. */
  country: string;
  contextOrganisationId?: string;
}

/** The change's header actions and their dialogs. */
export function ChangeActionsBar({
  change,
  subject,
  acts,
  numbers,
  country,
  contextOrganisationId,
}: ChangeActionsBarProps) {
  const notify = useToast();
  const [open, setOpen] = useState<ChangeAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const button = (id: ChangeAct, label: string) =>
    acts.includes(id)
      ? {
          id,
          label,
          onSelect: () => {
            setOpen(id);
          },
        }
      : undefined;
  const reject = button('reject', 'Reject');
  const withdraw = button('withdraw', 'Withdraw change');
  const dialog = (id: ChangeAct, done: string) => ({
    open: open === id,
    contextOrganisationId,
    onClose: close,
    onSuccess: () => {
      close();
      notify(done);
    },
  });
  const hidden = (
    <>
      <input type="hidden" name="memberId" value={change.memberId} />
      <input type="hidden" name="changeId" value={change.id} />
      <input type="hidden" name="rowVersion" value={change.rowVersion} />
    </>
  );
  return (
    <>
      <HeaderActions
        subject={subject}
        primary={button('approve', 'Approve')}
        secondary={reject ?? withdraw}
        more={reject && withdraw ? [withdraw] : []}
      />
      <ReasonDialog
        {...dialog('approve', 'Change approved')}
        title="Approve this change?"
        description={`The member's record changes at once.${
          numbers.length === 0
            ? ''
            : ' Read each number from its document, or a phone number from the signed form, and type it.'
        }`}
        confirmLabel="Approve"
        reason="none"
        action={approveChange}
        fields={(errors) => (
          <>
            {hidden}
            <input type="hidden" name="types" value={numbers.join(',')} />
            {numbers.map((type) =>
              type === 'PHONE' ? (
                <PhoneAgain key={type} country={country} error={errors[type]} />
              ) : (
                <TextField
                  key={type}
                  name={type}
                  label={identifierTypeLabel(type)}
                  required
                  error={Boolean(errors[type])}
                  helperText={errors[type]}
                  slotProps={{ htmlInput: { maxLength: 254, autoComplete: 'off' } }}
                />
              ),
            )}
          </>
        )}
      />
      <ReasonDialog
        {...dialog('reject', 'Change rejected')}
        tone="error"
        title="Reject this change?"
        description="The member stays as they are. It can't be opened again: a new change can be proposed."
        confirmLabel="Reject"
        reason="required"
        action={rejectChange}
        fields={() => hidden}
      />
      <ReasonDialog
        {...dialog('withdraw', 'Change withdrawn')}
        tone="error"
        title="Withdraw this change?"
        description="The member stays as they are. It can't be opened again: propose a new one if you need to."
        confirmLabel="Withdraw change"
        reason="none"
        action={withdrawChange}
        fields={() => hidden}
      />
    </>
  );
}
