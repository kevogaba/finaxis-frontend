'use client';

import { useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { approveStatusChange, rejectStatusChange, withdrawStatusChange } from '../status-actions';
import { statusChangesHref, type StatusKind } from '../status-query';
import { statusKindLabel, type StatusAct } from '../status-rules';
import { StatusAskDialog } from './status-ask-dialog';

const APPROVALS: Readonly<Record<string, { title: string; description: string }>> = {
  SUSPEND: {
    title: 'Suspend this member?',
    description:
      'They are suspended at once and can’t use the society’s services. They are told that they are suspended, but not why.',
  },
  LIFT: { title: 'Lift this suspension?', description: 'The member is active again at once.' },
  REACTIVATE: {
    title: 'Reactivate this member?',
    description: 'The member is active again at once.',
  },
};

const LABELS: Record<StatusAct, string> = {
  approve: 'Approve request',
  reject: 'Reject request',
  withdraw: 'Withdraw request',
};

interface StatusHeaderProps {
  /** The member's newest status change. */
  request: { id: string; kind: string; rowVersion: number } | null;
  member: { id: string; rowVersion: number; displayName: string };
  acts: readonly StatusAct[];
  /** What this person could ask for, while nothing waits. */
  ask: StatusKind | null;
  dataRequestHref?: string;
  contextOrganisationId?: string;
  /** The record's own actions, for every other tab. */
  children?: ReactNode;
}

/** The record's header actions on its Status changes tab: the request that waits, or the next one. */
export function StatusHeader({
  request,
  member,
  acts,
  ask,
  dataRequestHref,
  contextOrganisationId,
  children,
}: StatusHeaderProps) {
  const here = usePathname() === statusChangesHref(member.id);
  const notify = useToast();
  const [open, setOpen] = useState<StatusAct | 'ask' | null>(null);
  if (!here) return children;
  const close = () => {
    setOpen(null);
  };
  const button = (act: StatusAct) =>
    acts.includes(act)
      ? {
          id: act,
          label: LABELS[act],
          onSelect: () => {
            setOpen(act);
          },
        }
      : undefined;
  const reject = button('reject');
  const withdraw = button('withdraw');
  const dialog = (act: StatusAct, done: string) => ({
    open: open === act,
    confirmLabel: LABELS[act],
    contextOrganisationId,
    fields: () => (
      <>
        <input type="hidden" name="memberId" value={member.id} />
        <input type="hidden" name="requestId" value={request?.id} />
        <input type="hidden" name="rowVersion" value={request?.rowVersion} />
      </>
    ),
    onClose: close,
    onSuccess: () => {
      close();
      notify(done);
    },
  });
  const approval = APPROVALS[request?.kind ?? ''];
  return (
    <>
      <HeaderActions
        subject={member.displayName}
        primary={
          button('approve') ??
          (ask
            ? {
                id: 'ask',
                label: statusKindLabel(ask),
                onSelect: () => {
                  setOpen('ask');
                },
              }
            : undefined)
        }
        secondary={reject ?? withdraw}
        more={[
          ...(reject && withdraw ? [withdraw] : []),
          ...(dataRequestHref
            ? [{ id: 'data-request', label: 'Record a data request', href: dataRequestHref }]
            : []),
        ]}
      />
      {ask && (
        <StatusAskDialog
          kind={ask}
          open={open === 'ask'}
          member={member}
          contextOrganisationId={contextOrganisationId}
          onClose={close}
        />
      )}
      <ReasonDialog
        {...dialog('approve', 'Request approved')}
        title={approval?.title ?? 'Approve this request?'}
        description={approval?.description ?? 'The member’s status changes at once.'}
        reason="none"
        action={approveStatusChange}
      />
      <ReasonDialog
        {...dialog('reject', 'Request rejected')}
        title="Reject this request?"
        description="The member stays as they are. The reason is kept with the request."
        reason="required"
        tone="error"
        action={rejectStatusChange}
      />
      <ReasonDialog
        {...dialog('withdraw', 'Request withdrawn')}
        title="Withdraw your request?"
        description="The member stays as they are. You can ask again."
        reason="none"
        tone="error"
        action={withdrawStatusChange}
      />
    </>
  );
}
