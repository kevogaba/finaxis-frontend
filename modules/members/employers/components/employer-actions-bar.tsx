'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import {
  approveEmployer,
  deactivateEmployer,
  reactivateEmployer,
  rejectEmployer,
  withdrawEmployer,
} from '../employer-actions';
import {
  EMPLOYERS_PATH,
  PROPOSAL_LABELS,
  type EmployerAction,
  type EmployerProposal,
} from '../employer-rules';

type Confirmed = Exclude<EmployerAction, 'edit' | 'reject'>;

/** What each approval does. */
const APPROVAL_EFFECT: Record<EmployerProposal, string> = {
  REGISTRATION: "The employer becomes active, and can be chosen for a member's employment.",
  CHANGE: 'The new details replace the old ones, for every member employed there.',
  DEACTIVATION: 'No new employment can name this employer. Those already recorded stay.',
  REACTIVATION: "The employer can be chosen for a member's employment again.",
};

interface EmployerActionsBarProps {
  employerId: string;
  rowVersion: number;
  name: string;
  /** What is open to the reader now (`employerActions`). */
  actions: readonly EmployerAction[];
  /** What waits, when a decision is open. */
  proposal: EmployerProposal | null;
  contextOrganisationId: string;
}

/** The employer record's header actions and their dialogs. */
export function EmployerActionsBar({
  employerId,
  rowVersion,
  name,
  actions,
  proposal,
  contextOrganisationId,
}: EmployerActionsBarProps) {
  const notify = useToast();
  const [open, setOpen] = useState<EmployerAction | null>(null);
  const close = () => {
    setOpen(null);
  };
  const what = PROPOSAL_LABELS[proposal ?? 'CHANGE'];
  const subject = what.toLowerCase();

  const confirmed: Record<
    Confirmed,
    {
      action: typeof approveEmployer;
      title: string;
      description: string;
      label: string;
      done: string;
      tone: 'primary' | 'error';
    }
  > = {
    approve: {
      action: approveEmployer,
      title: `Approve this ${subject}?`,
      description: APPROVAL_EFFECT[proposal ?? 'CHANGE'],
      label: 'Approve',
      done: `${what} approved`,
      tone: 'primary',
    },
    withdraw: {
      action: withdrawEmployer,
      title: `Withdraw this ${subject}?`,
      description:
        proposal === 'REGISTRATION'
          ? 'The registration ends, and its code can be used again.'
          : 'The employer stays as it is. You can propose again.',
      label: 'Withdraw',
      done: `${what} withdrawn`,
      tone: 'error',
    },
    deactivate: {
      action: deactivateEmployer,
      title: 'Deactivate this employer?',
      description:
        'Someone else has to approve this. Then no new employment can name this employer. Those already recorded stay.',
      label: 'Deactivate',
      done: 'Sent for approval',
      tone: 'error',
    },
    reactivate: {
      action: reactivateEmployer,
      title: 'Reactivate this employer?',
      description:
        "Someone else has to approve this. Then the employer can be chosen for a member's employment again.",
      label: 'Reactivate',
      done: 'Sent for approval',
      tone: 'primary',
    },
  };

  const button = (id: Exclude<EmployerAction, 'edit'>): HeaderAction | undefined =>
    actions.includes(id)
      ? {
          id,
          label: id === 'reject' ? 'Reject' : confirmed[id].label,
          danger: id === 'deactivate',
          onSelect: () => {
            setOpen(id);
          },
        }
      : undefined;
  const reject = button('reject');
  const withdraw = button('withdraw');
  const deactivate = button('deactivate');
  const edit: HeaderAction | undefined = actions.includes('edit')
    ? { id: 'edit', label: 'Edit', href: `${EMPLOYERS_PATH}/${employerId}/edit` }
    : undefined;

  const hidden = (
    <>
      <input type="hidden" name="employerId" value={employerId} />
      <input type="hidden" name="rowVersion" value={rowVersion} />
    </>
  );
  return (
    <>
      <HeaderActions
        subject={name}
        primary={button('approve') ?? button('reactivate')}
        secondary={reject ?? withdraw ?? edit}
        more={[reject && withdraw, deactivate].filter((item) => item !== undefined)}
      />
      {(['approve', 'withdraw', 'deactivate', 'reactivate'] as const).map((id) => {
        const copy = confirmed[id];
        return (
          <ConfirmDialog
            key={id}
            open={open === id}
            title={copy.title}
            description={copy.description}
            confirmLabel={copy.label}
            tone={copy.tone}
            action={copy.action}
            contextOrganisationId={contextOrganisationId}
            onClose={close}
            onSuccess={() => {
              close();
              notify(copy.done);
            }}
          >
            {hidden}
          </ConfirmDialog>
        );
      })}
      <ReasonDialog
        open={open === 'reject'}
        title={`Reject this ${subject}?`}
        description={
          proposal === 'REGISTRATION'
            ? 'The registration ends, and its code can be used again.'
            : 'The employer stays as it is.'
        }
        confirmLabel="Reject"
        reason="required"
        reasonLabel="Reason for rejecting"
        reasonHelperText="Everyone who can view employers can read it."
        tone="error"
        action={rejectEmployer}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          close();
          notify(`${what} rejected`);
        }}
        fields={() => hidden}
      />
    </>
  );
}
