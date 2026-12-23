'use client';

import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ContentCopyOutlined from '@mui/icons-material/ContentCopyOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import { BlockedButton } from '@/components/data-display/blocked-button';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import NextLink from '@/components/navigation/next-link';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';
import { transitionMappingSetAction } from '../mapping-actions';
import type { MappingSetAction, MappingSetTransition } from '../mapping-rules';

export interface MappingSetActionView {
  action: MappingSetAction;
  allowed: boolean;
  /** Why it is blocked: shown under the disabled button. */
  reason?: string;
}

interface Copy {
  label: string;
  title: string;
  description: string;
  success: string;
  reason: boolean;
  destructive: boolean;
}

function copyFor(action: MappingSetTransition, code: string): Copy {
  switch (action) {
    case 'submit':
      return {
        label: 'Submit for approval',
        title: `Submit ${code} for approval?`,
        description:
          "Someone else must approve it. You can't change or cancel it while it waits; an approver can return it to you.",
        success: 'Submitted for approval',
        reason: false,
        destructive: false,
      };
    case 'approve':
      return {
        label: 'Approve',
        title: `Approve ${code}?`,
        description:
          "Posting rules can use this set as soon as you approve it. After that it can't be changed: a correction needs a new set with a new code.",
        success: 'Mapping set approved',
        reason: false,
        destructive: false,
      };
    case 'return':
      return {
        label: 'Return to draft',
        title: `Return ${code} to draft?`,
        description: 'Its author can change it and submit it again. They will see your reason.',
        success: 'Returned to draft',
        reason: true,
        destructive: false,
      };
    case 'cancel':
      return {
        label: 'Cancel draft',
        title: `Cancel the ${code} draft?`,
        description: "The draft closes and can't be reopened. Its code can be used again.",
        success: 'Draft cancelled',
        reason: true,
        destructive: true,
      };
    case 'retire':
      return {
        label: 'Retire',
        title: `Retire ${code}?`,
        description:
          "Every later posting that names this set will be refused, whatever its date. The platform doesn't check whether anything still uses it, so make sure first. It can't be brought back, and its code can't be used again.",
        success: 'Mapping set retired',
        reason: true,
        destructive: true,
      };
  }
}

/** The warning before an approval: the platform approves a set with gaps without a word. */
export function missingRolesWarning(missing: readonly string[]): string | null {
  if (missing.length === 0) return null;
  const count = missing.length === 1 ? '1 role has' : `${missing.length} roles have`;
  return `${count} no account: ${missing.join(', ')}. The platform doesn't check this. A posting that needs one of them will be refused.`;
}

interface MappingSetActionsProps {
  setId: string;
  code: string;
  rowVersion: number;
  actions: readonly MappingSetActionView[];
  /** The names of the roles this set leaves without an account. */
  missingRoles: readonly string[];
  /** Offered to a person who may create sets: the way to correct an approved one. */
  mayCopy: boolean;
  contextOrganisationId?: string;
}

/** The record's action bar. Each dialog mints its own idempotency key; a blocked action stays
 * visible, disabled, with its reason. */
export function MappingSetActions({
  setId,
  code,
  rowVersion,
  actions,
  missingRoles,
  mayCopy,
  contextOrganisationId,
}: MappingSetActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<MappingSetTransition | null>(null);
  const warning = missingRolesWarning(missingRoles);

  const button = (view: MappingSetActionView) => {
    if (view.action === 'edit') {
      return view.allowed ? (
        <Button
          key="edit"
          component={NextLink}
          href={`/accounting/mapping-sets/${setId}/edit`}
          variant="outlined"
          startIcon={<EditOutlined />}
        >
          Edit
        </Button>
      ) : (
        <BlockedButton key="edit" label="Edit" reason={view.reason ?? ''} />
      );
    }
    const action = view.action;
    const copy = copyFor(action, code);
    if (!view.allowed) {
      return <BlockedButton key={action} label={copy.label} reason={view.reason ?? ''} />;
    }
    return (
      <Button
        key={action}
        variant={copy.reason ? 'outlined' : 'contained'}
        color={copy.destructive ? 'error' : 'primary'}
        onClick={() => {
          setOpen(action);
        }}
      >
        {copy.label}
      </Button>
    );
  };

  const dialog = (action: MappingSetTransition) => {
    const copy = copyFor(action, code);
    const shared = {
      open: open === action,
      title: copy.title,
      description: copy.description,
      confirmLabel: copy.label,
      action: (previous: ActionResult | null, formData: FormData) => {
        formData.set('rowVersion', String(rowVersion));
        return transitionMappingSetAction(setId, action, previous, formData);
      },
      onClose: () => {
        setOpen(null);
      },
      onSuccess: () => {
        setOpen(null);
        notify(copy.success);
      },
      contextOrganisationId,
    };
    return copy.reason ? (
      <ReasonDialog
        key={action}
        {...shared}
        reason="required"
        tone={copy.destructive ? 'error' : 'default'}
      />
    ) : (
      <ConfirmDialog key={action} {...shared}>
        {action === 'approve' && warning !== null && (
          <Alert severity="warning" sx={{ mt: 3 }}>
            {warning}
          </Alert>
        )}
      </ConfirmDialog>
    );
  };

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
        {mayCopy && (
          <Button
            component={NextLink}
            href={`/accounting/mapping-sets/new?from=${setId}`}
            variant="outlined"
            startIcon={<ContentCopyOutlined />}
          >
            Copy to a new set
          </Button>
        )}
        {actions.map(button)}
      </Box>
      {actions.map((view) => (view.action === 'edit' ? null : dialog(view.action)))}
    </>
  );
}
