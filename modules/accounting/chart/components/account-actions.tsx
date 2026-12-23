'use client';

import { useState } from 'react';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';
import { transitionAccountAction } from '../chart-actions';
import { REASON_REQUIRED, type AccountAction } from '../chart-rules';

type Transition = Exclude<AccountAction, 'edit'>;

interface TransitionCopy {
  label: string;
  title: string;
  description: string;
  success: string;
  tone: 'primary' | 'error';
}

const DESTRUCTIVE: readonly AccountAction[] = ['deactivate', 'cancel'];

function copyFor(action: Transition, code: string): TransitionCopy {
  const tone = DESTRUCTIVE.includes(action) ? 'error' : 'primary';
  switch (action) {
    case 'submit':
      return {
        label: 'Submit for approval',
        title: `Submit ${code} for approval?`,
        description: 'A different person must approve the account before it becomes active.',
        success: 'Submitted for approval',
        tone,
      };
    case 'approve':
      return {
        label: 'Approve',
        title: `Approve ${code}?`,
        description: 'The account becomes active.',
        success: 'Account approved',
        tone,
      };
    case 'reject':
      return {
        label: 'Reject',
        title: `Reject ${code}?`,
        description: 'The account returns to draft so its author can amend it.',
        success: 'Account rejected',
        tone,
      };
    case 'deactivate':
      return {
        label: 'Deactivate',
        title: `Deactivate ${code}?`,
        description: 'The account stops accepting new postings.',
        success: 'Account deactivated',
        tone,
      };
    case 'cancel':
      return {
        label: 'Cancel draft',
        title: `Cancel the ${code} draft?`,
        description: "The draft closes and can't be reopened.",
        success: 'Draft cancelled',
        tone,
      };
  }
}

interface AccountActionsProps {
  accountId: string;
  /** Names the header's menu. */
  name: string;
  /** Named by each dialog's title. */
  code: string;
  /** What the account lets the holder do now (`availableAccountActions`). */
  actions: readonly AccountAction[];
  /** Other places to go from here: always in the menu. */
  links?: readonly HeaderAction[];
  /** The organisation the page rendered for (sent with each submit). */
  contextOrganisationId?: string;
}

/**
 * The record's header actions (docs/ui-patterns.md): Submit or Approve is the next step, and Edit or
 * Reject its counterpart. Each transition confirms in a dialog that mints its own idempotency key
 * and keeps the typed reason after a failure. Its server action is bound here, so no function
 * crosses from a Server Component.
 */
export function AccountActions({
  accountId,
  name,
  code,
  actions,
  links = [],
  contextOrganisationId,
}: AccountActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<Transition | null>(null);
  const transitions = actions.filter((action): action is Transition => action !== 'edit');
  const item = (action: Transition): HeaderAction => ({
    id: action,
    label: copyFor(action, code).label,
    danger: DESTRUCTIVE.includes(action),
    onSelect: () => {
      setOpen(action);
    },
  });
  const next = transitions.find((action) => action === 'submit' || action === 'approve');
  const counterpart: HeaderAction | null = transitions.includes('reject')
    ? item('reject')
    : actions.includes('edit')
      ? { id: 'edit', label: 'Edit', href: `/accounting/accounts/${accountId}/edit` }
      : null;

  return (
    <>
      <HeaderActions
        subject={name}
        primary={next && item(next)}
        secondary={counterpart}
        more={[...links, ...transitions.filter((action) => DESTRUCTIVE.includes(action)).map(item)]}
      />
      {transitions.map((action) => {
        const copy = copyFor(action, code);
        const bound = (previous: ActionResult | null, formData: FormData) =>
          transitionAccountAction(accountId, action, previous, formData);
        const onSuccess = () => {
          setOpen(null);
          notify(copy.success);
        };
        const onClose = () => {
          setOpen(null);
        };
        // Every transition takes a reason: required for reject, deactivate and cancel, optional for
        // submit and approve (contract B.1).
        return (
          <ReasonDialog
            key={action}
            open={open === action}
            title={copy.title}
            description={copy.description}
            confirmLabel={copy.label}
            reason={REASON_REQUIRED.includes(action) ? 'required' : 'optional'}
            action={bound}
            tone={copy.tone === 'error' ? 'error' : 'default'}
            onClose={onClose}
            onSuccess={onSuccess}
            contextOrganisationId={contextOrganisationId}
          />
        );
      })}
    </>
  );
}
