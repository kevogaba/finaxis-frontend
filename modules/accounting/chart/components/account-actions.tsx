'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import AddOutlined from '@mui/icons-material/AddOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import { BlockedButton } from '@/components/data-display/blocked-button';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import NextLink from '@/components/navigation/next-link';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';
import { transitionAccountAction } from '../chart-actions';
import { REASON_REQUIRED, type AccountAction } from '../chart-rules';

/** An action the holder may take, and whether the account's status lets it run now. */
export interface AccountActionView {
  action: AccountAction;
  allowed: boolean;
  /** Why it is blocked: shown under the disabled button. */
  reason?: string;
}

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
  /** Named by each dialog's title. */
  code: string;
  /** Each action the holder may see, in the order shown. Edit is a link when it is allowed. */
  actions: readonly AccountActionView[];
  /** The organisation the page rendered for (sent with each submit). */
  contextOrganisationId?: string;
  /** Where Add child account goes (the create form, parent prefilled); absent when not offered. */
  addChildHref?: string;
}

/**
 * The record's action bar. Each transition confirms in a dialog that mints its own idempotency key
 * and keeps the typed reason after a failure; a blocked action stays visible, disabled, with its
 * reason. Its server action is bound here, so no function crosses from a Server Component.
 */
export function AccountActions({
  accountId,
  code,
  actions,
  contextOrganisationId,
  addChildHref,
}: AccountActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<Transition | null>(null);
  const transitions = actions.filter(
    (view): view is AccountActionView & { action: Transition } => view.action !== 'edit',
  );
  const edit = actions.find((view) => view.action === 'edit');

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
        {addChildHref && (
          <Button
            component={NextLink}
            href={addChildHref}
            variant="outlined"
            startIcon={<AddOutlined />}
          >
            Add child account
          </Button>
        )}
        {edit &&
          (edit.allowed ? (
            <Button
              component={NextLink}
              href={`/accounting/accounts/${accountId}/edit`}
              variant="outlined"
              startIcon={<EditOutlined />}
            >
              Edit
            </Button>
          ) : (
            <BlockedButton label="Edit" reason={edit.reason ?? ''} startIcon={<EditOutlined />} />
          ))}
        {transitions.map((view) =>
          view.allowed ? (
            <Button
              key={view.action}
              variant={DESTRUCTIVE.includes(view.action) ? 'outlined' : 'contained'}
              color={DESTRUCTIVE.includes(view.action) ? 'error' : 'primary'}
              onClick={() => {
                setOpen(view.action);
              }}
            >
              {copyFor(view.action, code).label}
            </Button>
          ) : (
            <BlockedButton
              key={view.action}
              label={copyFor(view.action, code).label}
              reason={view.reason ?? ''}
            />
          ),
        )}
      </Box>
      {transitions.map((view) => {
        const action = view.action;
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
