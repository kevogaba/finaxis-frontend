'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import EditOutlined from '@mui/icons-material/EditOutlined';
import { BlockedButton } from '@/components/data-display/blocked-button';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import NextLink from '@/components/navigation/next-link';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';
import { journalTransitionAction } from '../journal-actions';
import type { JournalAction } from '../journal-rules';

/** A transition the holder may take, and whether the journal's state lets it run now. */
export interface JournalActionView {
  action: Exclude<JournalAction, 'edit'>;
  allowed: boolean;
  /** Why it is blocked: shown under the disabled button. */
  reason?: string;
  /** Approve is blocked by the branch: offers the way to the branch selection (R4). */
  changeBranch?: boolean;
}

type Transition = JournalActionView['action'];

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
  /** The transitions the holder may see, in the order shown. */
  actions: readonly JournalActionView[];
  /** The record's edit page, when Edit is shown. */
  editHref: string | null;
  /** Edit as the holder may take it: `null` when the holder may not see it at all. */
  edit: { allowed: boolean; reason?: string } | null;
  /** The organisation the page rendered for (sent with each submit). */
  contextOrganisationId?: string;
}

/**
 * The record's action bar. Each transition confirms in a dialog that mints its own idempotency key
 * and keeps the typed input after a named failure; a blocked action stays visible, disabled, with
 * its reason. The server action is bound here, so no function crosses from a Server Component.
 */
export function JournalActions({
  journalId,
  title,
  actions,
  editHref,
  edit,
  contextOrganisationId,
}: JournalActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<Transition | null>(null);

  return (
    <>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-start',
          justifyContent: 'flex-end',
          gap: 2,
          '& > *': { flexGrow: { xs: 1, md: 0 } },
        }}
      >
        {edit &&
          (edit.allowed && editHref !== null ? (
            <Button
              component={NextLink}
              href={editHref}
              variant="outlined"
              startIcon={<EditOutlined />}
            >
              Edit
            </Button>
          ) : (
            <BlockedButton label="Edit" reason={edit.reason ?? ''} startIcon={<EditOutlined />} />
          ))}
        {actions.map((view) => {
          const copy = copyFor(view.action, title);
          if (!view.allowed) {
            return (
              <Box key={view.action} sx={{ display: 'grid', gap: 0.5, justifyItems: 'start' }}>
                <BlockedButton label={copy.label} reason={view.reason ?? ''} />
                {view.changeBranch && (
                  <Link component={NextLink} href="/select-context" variant="body2">
                    Change branch
                  </Link>
                )}
              </Box>
            );
          }
          return (
            <Button
              key={view.action}
              variant={DESTRUCTIVE.includes(view.action) ? 'outlined' : 'contained'}
              color={DESTRUCTIVE.includes(view.action) ? 'error' : 'primary'}
              onClick={() => {
                setOpen(view.action);
              }}
            >
              {copy.label}
            </Button>
          );
        })}
      </Box>
      {actions.map((view) => {
        const action = view.action;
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
