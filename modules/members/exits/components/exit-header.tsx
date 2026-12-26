'use client';

import { useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { useStatusAsk } from '../../status/components/status-ask-dialog';
import type { StatusKind } from '../../status/status-query';
import {
  approveWithdrawal,
  completeExit,
  rejectWithdrawal,
  takeBackWithdrawal,
  withdrawExit,
} from '../exit-actions';
import { exitsHref } from '../exit-query';
import type { ExitAct } from '../exit-rules';

const LABELS: Record<ExitAct, string> = {
  complete: 'Complete exit',
  withdraw: 'Withdraw exit',
  'approve-withdrawal': 'Approve withdrawal',
  'reject-withdrawal': 'Reject withdrawal',
  'take-back': 'Take back request',
};

interface OpenExit {
  id: string;
  kind: string;
  rowVersion: number;
  daysRemaining: number | null;
  /** What the member is again if the exit is withdrawn. */
  previousStatus: string;
}

interface ExitHeaderProps {
  member: { id: string; rowVersion: number; displayName: string };
  /** The member's open exit. */
  exit: OpenExit | null;
  acts: readonly ExitAct[];
  /** Where an exit is recorded, by somebody who can. */
  recordHref?: string;
  /** What else a member's record leads to. */
  links?: readonly HeaderAction[];
  /** The status change this person could ask for: it is on every tab. */
  statusAsk?: StatusKind | null;
  contextOrganisationId?: string;
  /** The record's own actions, for every other tab. */
  children?: ReactNode;
}

function withdrawalEffect({ daysRemaining, previousStatus }: OpenExit): string {
  const back = `The member is ${previousStatus.toLowerCase()} again`;
  if (daysRemaining === null) {
    return `${back} at once while the notice runs. After it, somebody else has to approve this.`;
  }
  return daysRemaining > 0
    ? `${back} at once.`
    : `The exit has taken effect, so somebody else has to approve this. ${back} once they do.`;
}

/** The record's header actions on its Exits tab: what can be done to the open exit. */
export function ExitHeader({
  member,
  exit,
  acts,
  recordHref,
  links = [],
  statusAsk = null,
  contextOrganisationId,
  children,
}: ExitHeaderProps) {
  const here = usePathname() === exitsHref(member.id);
  const notify = useToast();
  const [open, setOpen] = useState<ExitAct | null>(null);
  const status = useStatusAsk(statusAsk, member, contextOrganisationId);
  if (!here) return children;
  const close = () => {
    setOpen(null);
  };
  const button = (act: ExitAct): HeaderAction | undefined =>
    acts.includes(act)
      ? {
          id: act,
          label: LABELS[act],
          onSelect: () => {
            setOpen(act);
          },
        }
      : undefined;
  const reject = button('reject-withdrawal');
  const takeBack = button('take-back');
  const dialog = (act: ExitAct, done: string) => ({
    open: open === act,
    confirmLabel: LABELS[act],
    contextOrganisationId,
    fields: () => (
      <>
        <input type="hidden" name="memberId" value={member.id} />
        <input type="hidden" name="exitId" value={exit?.id} />
        <input type="hidden" name="rowVersion" value={exit?.rowVersion} />
      </>
    ),
    onClose: close,
    onSuccess: () => {
      close();
      notify(done);
    },
  });
  return (
    <>
      <HeaderActions
        subject={member.displayName}
        primary={
          button('approve-withdrawal') ??
          button('complete') ??
          (recordHref ? { id: 'record', label: 'Record an exit', href: recordHref } : undefined)
        }
        secondary={reject ?? button('withdraw') ?? takeBack}
        more={[...(reject && takeBack ? [takeBack] : []), ...links, ...status.actions]}
      />
      {status.dialog}
      {exit && (
        <>
          <ReasonDialog
            {...dialog('complete', 'Exit completed')}
            title="Complete this exit?"
            description={`The member leaves for good. Their employment ends, and an open KYC review is cancelled.${
              exit.kind === 'DECEASED'
                ? ' Their nominees are asked to contact your office, where a message can reach them.'
                : ''
            } This can’t be undone.`}
            reason="none"
            tone="error"
            action={completeExit}
          />
          <ReasonDialog
            {...dialog(
              'withdraw',
              exit.daysRemaining === 0 ? 'Request sent: withdraw the exit' : 'Exit withdrawn',
            )}
            title="Withdraw this exit?"
            description={withdrawalEffect(exit)}
            reason="required"
            tone="error"
            action={withdrawExit}
          />
          <ReasonDialog
            {...dialog('approve-withdrawal', 'Exit withdrawn')}
            title="Approve this withdrawal?"
            description={`The exit ends, and the member is ${exit.previousStatus.toLowerCase()} again at once.`}
            reason="none"
            action={approveWithdrawal}
          />
          <ReasonDialog
            {...dialog('reject-withdrawal', 'Withdrawal rejected')}
            title="Reject this withdrawal?"
            description="The exit goes on. The reason is kept with it."
            reason="required"
            tone="error"
            action={rejectWithdrawal}
          />
          <ReasonDialog
            {...dialog('take-back', 'Request taken back')}
            title="Take back your request?"
            description="The exit goes on. You can ask again."
            reason="none"
            tone="error"
            action={takeBackWithdrawal}
          />
        </>
      )}
    </>
  );
}
