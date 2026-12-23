'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';
import { journalTransitionAction } from '../journal-actions';
import type { JournalAction } from '../journal-rules';

type Transition = Exclude<JournalAction, 'edit'>;

interface TransitionCopy {
  label: string;
  title: string;
  description: string;
  success: string;
  tone: 'primary' | 'error';
}

/** Submit and approve take no reason (ConfirmDialog); the rest take one (ReasonDialog). */
const REASON_DIALOG: readonly Transition[] = ['reject', 'cancel', 'cancelStranded'];
const DESTRUCTIVE: readonly Transition[] = ['cancel', 'cancelStranded'];

function copyFor(action: Transition, title: string): TransitionCopy {
  switch (action) {
    case 'submit':
      return {
        label: 'Submit for approval',
        title: `Submit ${title} for approval?`,
        description: "A different person approves it. You can't edit it while it waits.",
        success: 'Submitted for approval',
        tone: 'primary',
      };
    case 'approve':
      return {
        label: 'Approve',
        title: `Approve and post ${title}?`,
        description:
          "The journal is posted to the ledger and can't be edited again; a correction is a reversal.",
        success: 'Journal approved and posted',
        tone: 'primary',
      };
    case 'reject':
      return {
        label: 'Reject',
        title: `Reject ${title}?`,
        description: 'It returns to its maker as a draft with your reason.',
        success: 'Journal rejected',
        tone: 'primary',
      };
    case 'cancel':
      return {
        label: 'Cancel journal',
        title: `Cancel ${title}?`,
        description: "A cancelled journal can't be used again.",
        success: 'Journal cancelled',
        tone: 'error',
      };
    case 'cancelStranded':
      return {
        label: 'Cancel stranded draft',
        title: 'Cancel this stranded draft?',
        description: "Use this when the draft's maker can no longer act on it.",
        success: 'Stranded draft cancelled',
        tone: 'error',
      };
  }
}

interface JournalActionsProps {
  journalId: string;
  /** Named by each dialog's title. */
  title: string;
  /** What the holder may do now (`journalNextSteps`). */
  actions: readonly JournalAction[];
  /** The record's edit page. */
  editHref: string;
  /** The organisation the page rendered for (sent with each submit). */
  contextOrganisationId?: string;
}

/**
 * The record's header actions. Each transition confirms in a dialog that mints its own idempotency
 * key and keeps the typed input after a named failure. The server action is bound here, so no
 * function crosses from a Server Component.
 */
export function JournalActions({
  journalId,
  title,
  actions,
  editHref,
  contextOrganisationId,
}: JournalActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<Transition | null>(null);

  const transitions = actions.filter((action) => action !== 'edit');
  const button = (action: Transition): HeaderAction | null =>
    transitions.includes(action)
      ? {
          id: action,
          label: copyFor(action, title).label,
          danger: DESTRUCTIVE.includes(action),
          onSelect: () => {
            setOpen(action);
          },
        }
      : null;
  const edit = actions.includes('edit') ? { id: 'edit', label: 'Edit', href: editHref } : null;

  return (
    <>
      <HeaderActions
        subject={title}
        primary={button('submit') ?? button('approve')}
        secondary={edit ?? button('reject')}
        more={[button('cancel'), button('cancelStranded')].filter((item) => item !== null)}
      />
      {transitions.map((action) => {
        const copy = copyFor(action, title);
        const bound = (previous: ActionResult | null, formData: FormData) =>
          journalTransitionAction(journalId, action, previous, formData);
        const onSuccess = () => {
          setOpen(null);
          notify(copy.success);
        };
        const onClose = () => {
          setOpen(null);
        };
        if (!REASON_DIALOG.includes(action)) {
          return (
            <ConfirmDialog
              key={action}
              open={open === action}
              title={copy.title}
              description={copy.description}
              confirmLabel={copy.label}
              tone={copy.tone}
              action={bound}
              onClose={onClose}
              onSuccess={onSuccess}
              contextOrganisationId={contextOrganisationId}
            />
          );
        }
        const optional = action === 'cancel';
        return (
          <ReasonDialog
            key={action}
            open={open === action}
            title={copy.title}
            description={copy.description}
            confirmLabel={copy.label}
            {...(optional
              ? { reason: 'optional', reasonLabel: 'Reason (optional)' }
              : { reason: 'required' })}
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
