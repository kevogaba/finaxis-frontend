'use client';

import { useState } from 'react';
import TextField from '@mui/material/TextField';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { AskRequestDialog, type AskedAccount } from '../../requests/components/ask-request-dialog';
import {
  approveCase,
  proposeCase,
  recordClaim,
  recordNotice,
  rejectCase,
  withdrawCase,
} from '../unclaimed-actions';
import { caseMinutePath, type CaseAct } from '../unclaimed-rules';

const SECONDARY: readonly CaseAct[] = ['reject', 'withdraw', 'notice', 'minute', 'return'];

interface UnclaimedActionsMenuProps {
  caseId: string;
  account: AskedAccount;
  /** The next step first. */
  acts: readonly CaseAct[];
  /** The days recorded before, ISO, and the days that can be entered. */
  notice: { memberToldOn: string; kinToldOn: string; earliest: string; latest: string };
  minuteAttached: boolean;
  /** What approving does. */
  approval: string;
  contextOrganisationId: string;
}

/** What this person can do with a case, and the dialog of each. */
export function UnclaimedActionsMenu({
  caseId,
  account,
  acts,
  notice,
  minuteAttached,
  approval,
  contextOrganisationId,
}: UnclaimedActionsMenuProps) {
  const notify = useToast();
  const [open, setOpen] = useState<CaseAct | null>(null);
  const told = notice.memberToldOn !== '' || notice.kinToldOn !== '';
  const labels: Record<CaseAct, string> = {
    notice: told ? 'Change the notice' : 'Record the notice',
    minute: minuteAttached ? 'Attach another minute' : 'Attach the minute',
    propose: 'Propose it for approval',
    approve: 'Approve',
    reject: 'Reject',
    withdraw: 'Take back',
    return: 'Bring back into use',
    reclaim: 'Record the member’s claim',
  };
  const items = acts.map((id) =>
    id === 'minute'
      ? { id, label: labels[id], href: caseMinutePath(caseId) }
      : {
          id,
          label: labels[id],
          onSelect: () => {
            setOpen(id);
          },
        },
  );
  // The next step: nobody was told, then the minute, then the proposal and its decision.
  const next: CaseAct | undefined = (
    [
      'approve',
      'propose',
      'reclaim',
      ...(told ? [] : ['notice' as const]),
      ...(minuteAttached ? [] : ['minute' as const]),
    ] as const
  ).find((id) => acts.includes(id));
  const primary = items.find(({ id }) => id === next);
  const secondary = SECONDARY.filter((id) => id !== next)
    .map((id) => items.find((item) => item.id === id))
    .find((item) => item !== undefined);
  const close = () => {
    setOpen(null);
  };
  const shared = (id: CaseAct, message: string) => ({
    open: open === id,
    contextOrganisationId,
    onClose: close,
    onSuccess: () => {
      close();
      notify(message);
    },
  });
  const target = <input type="hidden" name="caseId" value={caseId} />;
  return (
    <>
      <HeaderActions
        subject={account.accountNumber}
        primary={primary}
        secondary={secondary}
        more={items.filter((item) => item !== primary && item !== secondary)}
      />
      <ReasonDialog
        {...shared('notice', 'Notice recorded')}
        title={told ? 'Change the notice?' : 'Record the notice'}
        description="The days the law gives the member run from the latest day you enter here."
        confirmLabel="Record it"
        reason="none"
        action={recordNotice}
        fields={(errors) => (
          <>
            {target}
            <TextField
              name="memberToldOn"
              type="date"
              label="Member told on"
              defaultValue={notice.memberToldOn}
              error={errors.memberToldOn !== undefined}
              helperText={errors.memberToldOn}
              slotProps={{
                inputLabel: { shrink: true },
                htmlInput: { min: notice.earliest, max: notice.latest },
              }}
            />
            <TextField
              name="kinToldOn"
              type="date"
              label="Next of kin told on"
              defaultValue={notice.kinToldOn}
              error={errors.kinToldOn !== undefined}
              helperText={errors.kinToldOn ?? 'Only when the member can’t be reached.'}
              slotProps={{
                inputLabel: { shrink: true },
                htmlInput: { min: notice.earliest, max: notice.latest },
              }}
            />
          </>
        )}
      />
      <ConfirmDialog
        {...shared('propose', 'Sent for approval')}
        title="Propose it for approval?"
        description={`${approval} Nothing moves until a second person approves.`}
        confirmLabel="Propose it"
        action={proposeCase}
      >
        {target}
      </ConfirmDialog>
      <ConfirmDialog
        {...shared('approve', 'Approved')}
        title="Approve this?"
        description={approval}
        confirmLabel="Approve"
        action={approveCase}
      >
        {target}
      </ConfirmDialog>
      <ReasonDialog
        {...shared('reject', 'Rejected')}
        title="Reject this?"
        description="The money stays in the account. It can be proposed again once what you write here is put right."
        confirmLabel="Reject"
        reason="required"
        reasonLabel="Reason for rejecting"
        tone="error"
        action={rejectCase}
        fields={() => target}
      />
      <ConfirmDialog
        {...shared('withdraw', 'Taken back')}
        title="Take this back?"
        description="The money stays in the account. You can propose it again."
        confirmLabel="Take it back"
        action={withdrawCase}
      >
        {target}
      </ConfirmDialog>
      <ReasonDialog
        {...shared('reclaim', 'Claim recorded')}
        title="Record the member’s claim"
        description="The authority paid the member. Nothing moves in the SACCO’s books."
        confirmLabel="Record it"
        reason="none"
        action={recordClaim}
        fields={(errors) => (
          <>
            {target}
            <TextField
              name="reference"
              label="The authority’s reference"
              required
              error={errors.reference !== undefined}
              helperText={errors.reference ?? 'Never write a person’s name here.'}
              slotProps={{ htmlInput: { maxLength: 200, autoComplete: 'off' } }}
            />
          </>
        )}
      />
      <AskRequestDialog
        account={account}
        kind={open === 'return' ? 'REACTIVATE' : null}
        onClose={close}
        contextOrganisationId={contextOrganisationId}
      />
    </>
  );
}
