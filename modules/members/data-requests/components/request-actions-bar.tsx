'use client';

import { useState } from 'react';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { completeDataRequest, eraseMember, refuseDataRequest } from '../request-actions';
import { OUTCOMES, outcomeLabel, type RequestAction } from '../request-rules';

interface RequestActionsBarProps {
  requestId: string;
  /** What the request is, for the menu's name. */
  title: string;
  actions: readonly RequestAction[];
  /** Whose details an erasure takes away: what its approver types. */
  subject: { memberNumber: string | null; displayName: string } | null;
  contextOrganisationId: string;
}

const LABELS: Record<RequestAction, string> = {
  complete: 'Complete',
  refuse: 'Refuse',
  erase: 'Approve erasure',
};

/** The request's header actions and their dialogs. */
export function RequestActionsBar({
  requestId,
  title,
  actions,
  subject,
  contextOrganisationId,
}: RequestActionsBarProps) {
  const notify = useToast();
  const [open, setOpen] = useState<RequestAction | null>(null);
  const close = () => {
    setOpen(null);
  };
  const button = (id: RequestAction): HeaderAction | undefined =>
    actions.includes(id)
      ? {
          id,
          label: LABELS[id],
          onSelect: () => {
            setOpen(id);
          },
        }
      : undefined;
  const dialog = (id: RequestAction, done: string) => ({
    open: open === id,
    confirmLabel: LABELS[id],
    contextOrganisationId,
    onClose: close,
    onSuccess: () => {
      close();
      notify(done);
    },
  });
  const request = <input type="hidden" name="requestId" value={requestId} />;
  const typed = subject?.memberNumber ?? subject?.displayName;
  return (
    <>
      <HeaderActions
        subject={title}
        primary={button('complete') ?? button('erase')}
        secondary={button('refuse')}
      />
      <ReasonDialog
        {...dialog('complete', 'Request completed')}
        title="Complete this request?"
        description="It can't be opened again."
        reason="none"
        action={completeDataRequest}
        fields={(fieldErrors) => (
          <>
            {request}
            <TextField
              select
              name="outcome"
              label="How it ended"
              required
              defaultValue=""
              error={Boolean(fieldErrors.outcome)}
              helperText={fieldErrors.outcome}
            >
              {OUTCOMES.map((outcome) => (
                <MenuItem key={outcome} value={outcome}>
                  {outcomeLabel(outcome)}
                </MenuItem>
              ))}
            </TextField>
          </>
        )}
      />
      <ReasonDialog
        {...dialog('refuse', 'Request refused')}
        title="Refuse this request?"
        description="It can't be opened again."
        reason="required"
        reasonLabel="Reason for refusing"
        reasonHelperText="Everyone who can view data requests can read it."
        tone="error"
        action={refuseDataRequest}
        fields={() => request}
      />
      {typed !== undefined && (
        <ReasonDialog
          {...dialog('erase', 'Details erased')}
          title="Erase this person's details for good?"
          description={`${subject?.displayName ?? ''} loses their name, contacts, addresses, next of kin, employment and documents here. They no longer sign for other members, and their other open requests are closed. This can't be undone.`}
          reason="none"
          tone="error"
          action={eraseMember}
          fields={(fieldErrors) => (
            <>
              {request}
              <TextField
                name="confirmation"
                label={subject?.memberNumber ? 'Their member number' : 'Their name'}
                required
                autoComplete="off"
                error={Boolean(fieldErrors.confirmation)}
                helperText={fieldErrors.confirmation ?? `Type ${typed} to confirm.`}
                slotProps={{ htmlInput: { maxLength: 400 } }}
              />
            </>
          )}
        />
      )}
    </>
  );
}
