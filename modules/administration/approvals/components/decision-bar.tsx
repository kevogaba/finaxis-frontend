'use client';

import { useRef, useState } from 'react';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';
import { returnBranch } from '@/modules/administration/branches/branch-actions';
import { sendBackCopy } from '@/modules/administration/branches/branch-rules';
import { approveUser, rejectUser } from '../approval-actions';
import {
  ACTIVATED_TOAST,
  APPROVED_TOAST,
  decisionCopy,
  REJECTED_TOAST,
  type ApprovalOutcome,
} from '../approval-copy';
import type { ApprovalDecision } from '../approval-rules';
import { activatePendingBranch } from '../branch-activation-actions';

/** What the dialogs post: the membership or the branch the decision writes; the action reads its
 * state again by that id. The membership's comes from the user read (BG-09). */
export type DecisionSubject =
  { kind: 'membership'; membershipId: string } | { kind: 'branch'; branchId: string };

interface DecisionBarProps {
  subject: DecisionSubject;
  /** The person's or the branch's name, for the dialog titles. */
  name: string;
  /** What is open to the holder now (`openUserDecisions`, `openBranchActions`). */
  decisions: readonly ApprovalDecision[];
  /** I2: the organisation the page rendered for; forwarded to every dialog as a hidden field. */
  contextOrganisationId: string;
}

function successToast(decision: ApprovalDecision, outcome: ApprovalOutcome, name: string): string {
  switch (decision) {
    case 'approve':
      return APPROVED_TOAST[outcome];
    case 'reject':
      return REJECTED_TOAST;
    case 'activate':
      return ACTIVATED_TOAST;
    case 'withdraw':
    case 'return':
      return sendBackCopy(decision, name).success;
  }
}

/** The decisions' Server Actions but Approve's, which the bar wraps to keep its outcome; Withdraw
 * and Return share the return route. */
const REASON_ACTIONS = {
  reject: rejectUser,
  activate: activatePendingBranch,
  withdraw: returnBranch,
  return: returnBranch,
};

/** The approval pages' header actions (spec §10.6, docs/ui-patterns.md): Approve and Reject &
 * revoke for a user, Activate and Return (or its maker's Withdraw) for a branch. Primitive props only, so the Server
 * Component page can render it. */
export function DecisionBar({ subject, name, decisions, contextOrganisationId }: DecisionBarProps) {
  const notify = useToast();
  const [open, setOpen] = useState<ApprovalDecision | null>(null);
  // Ruling 10: the approval's echo says which way it went; the wrapper below keeps it for the toast.
  const outcomeRef = useRef<ApprovalOutcome>('recorded');
  const approve = async (
    previous: ActionResult | null,
    formData: FormData,
  ): Promise<ActionResult> => {
    const result = await approveUser(previous, formData);
    if (result.ok) outcomeRef.current = result.outcome;
    return result;
  };

  const items = decisions.map((id) => ({
    id,
    label: decisionCopy(id, name).label,
    onSelect: () => {
      setOpen(id);
    },
  }));
  const forward = items.find((item) => item.id === 'approve' || item.id === 'activate');
  const hiddenFields =
    subject.kind === 'membership' ? (
      <input type="hidden" name="membershipId" value={subject.membershipId} />
    ) : (
      <input type="hidden" name="branchId" value={subject.branchId} />
    );

  return (
    <>
      <HeaderActions
        subject={name}
        primary={forward}
        secondary={items.find((item) => item !== forward)}
      />
      {decisions.map((id) => {
        const copy = decisionCopy(id, name);
        const close = () => {
          setOpen(null);
        };
        const succeed = () => {
          setOpen(null);
          notify(successToast(id, outcomeRef.current, name));
        };
        return (
          <ReasonDialog
            key={id}
            open={open === id}
            title={copy.title}
            description={copy.description}
            confirmLabel={copy.label}
            reason={copy.reason}
            reasonLabel={copy.reasonLabel}
            reasonHelperText={copy.reasonHelperText}
            tone={copy.destructive ? 'error' : 'default'}
            action={id === 'approve' ? approve : REASON_ACTIONS[id]}
            contextOrganisationId={contextOrganisationId}
            onClose={close}
            onSuccess={succeed}
            fields={() => hiddenFields}
          />
        );
      })}
    </>
  );
}
