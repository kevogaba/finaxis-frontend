'use client';

import { useState } from 'react';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { FormAction } from '@/lib/api/action-result';
import {
  activateBranch,
  closeBranch,
  discardBranch,
  reactivateBranch,
  returnBranch,
  submitBranch,
  suspendBranch,
} from '../branch-actions';
import { sendBackCopy, type BranchLifecycleAction } from '../branch-rules';

interface ActionCopy {
  label: string;
  title: string;
  description: string;
  reason: 'optional' | 'required';
  reasonLabel?: string;
  success: string;
  action: FormAction;
}

/** Destructive: an alertdialog. */
const DESTRUCTIVE: readonly BranchLifecycleAction[] = ['discard', 'close'];
/** Where each action sits in the header; the rest are in the menu, the dangerous ones in red. */
const PRIMARY: readonly BranchLifecycleAction[] = ['submit', 'activate', 'reactivate'];
const SECONDARY: readonly BranchLifecycleAction[] = ['withdraw', 'return'];
const DANGER: readonly BranchLifecycleAction[] = ['discard', 'suspend', 'close'];

function copyFor(
  id: BranchLifecycleAction,
  name: string,
  code: string,
  selectedHere: boolean,
): ActionCopy {
  // A branch-selected context becomes invalid once its branch leaves ACTIVE (contract §E.4).
  const leavesContext = selectedHere
    ? ' You are working in this branch, so you will choose a working context again afterwards.'
    : '';
  switch (id) {
    case 'submit':
      return {
        label: 'Submit for approval',
        title: `Submit ${name} for approval?`,
        description: 'A different administrator must activate it before anyone can work in it.',
        reason: 'optional',
        success: 'Submitted for approval',
        action: submitBranch,
      };
    case 'discard':
      return {
        label: 'Discard draft',
        title: `Discard the ${name} draft?`,
        description: `The draft closes and can't be reopened. Its code ${code} stays taken.`,
        reason: 'required',
        success: 'Draft discarded',
        action: discardBranch,
      };
    case 'activate':
      return {
        label: 'Activate',
        title: `Activate ${name}?`,
        description: 'The branch becomes available for user assignments and as a working context.',
        reason: 'optional',
        success: 'Branch activated',
        action: activateBranch,
      };
    case 'withdraw':
    case 'return':
      return { ...sendBackCopy(id, name), reason: 'required', action: returnBranch };
    case 'suspend':
      return {
        label: 'Suspend',
        title: `Suspend ${name}?`,
        description: `Nobody can work in a suspended branch until it is reactivated.${leavesContext}`,
        reason: 'required',
        success: 'Branch suspended',
        action: suspendBranch,
      };
    case 'reactivate':
      return {
        label: 'Reactivate',
        title: `Reactivate ${name}?`,
        description: 'The branch becomes active again for its assigned users.',
        reason: 'optional',
        success: 'Branch reactivated',
        action: reactivateBranch,
      };
    case 'close':
      return {
        label: 'Close branch',
        title: `Close ${name}?`,
        description: `Closing is permanent. It is refused while users are still assigned here or child branches are active.${leavesContext}`,
        reason: 'required',
        success: 'Branch closed',
        action: closeBranch,
      };
  }
}

interface BranchLifecycleActionsProps {
  branchId: string;
  /** The edit page, when `canEditBranch` (BG-13); a link. */
  editHref?: string;
  /** Named by Discard: the code stays taken. */
  branchCode: string;
  branchName: string;
  /** What is open to the holder now (`openBranchActions`). */
  actions: readonly BranchLifecycleAction[];
  /** This branch is the user's selected working context. */
  selectedHere: boolean;
  /** I2: the organisation the page rendered for; forwarded to `ReasonDialog` as a hidden field. */
  contextOrganisationId?: string;
}

/** The branch record's header actions (spec §10.3, docs/ui-patterns.md). */
export function BranchLifecycleActions({
  branchId,
  editHref,
  branchCode,
  branchName,
  actions,
  selectedHere,
  contextOrganisationId,
}: BranchLifecycleActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<BranchLifecycleAction | null>(null);

  const items = actions.map((id) => ({
    id,
    label: copyFor(id, branchName, branchCode, selectedHere).label,
    danger: DANGER.includes(id),
    onSelect: () => {
      setOpen(id);
    },
  }));
  const primary = items.find((item) => PRIMARY.includes(item.id));
  const counterpart = items.find((item) => SECONDARY.includes(item.id));
  const edit: HeaderAction | null = editHref ? { id: 'edit', label: 'Edit', href: editHref } : null;

  return (
    <>
      <HeaderActions
        subject={branchName}
        primary={primary}
        secondary={counterpart ?? edit}
        more={[
          ...(counterpart && edit ? [edit] : []),
          ...items.filter((item) => item !== primary && item !== counterpart),
        ]}
      />
      {actions.map((id) => {
        const copy = copyFor(id, branchName, branchCode, selectedHere);
        return (
          <ReasonDialog
            key={id}
            open={open === id}
            title={copy.title}
            description={copy.description}
            confirmLabel={copy.label}
            reason={copy.reason}
            reasonLabel={copy.reasonLabel}
            action={copy.action}
            tone={DESTRUCTIVE.includes(id) ? 'error' : 'default'}
            contextOrganisationId={contextOrganisationId}
            onClose={() => {
              setOpen(null);
            }}
            onSuccess={() => {
              setOpen(null);
              notify(copy.success);
            }}
            fields={() => <input type="hidden" name="branchId" value={branchId} />}
          />
        );
      })}
    </>
  );
}
