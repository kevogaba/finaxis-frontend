'use client';

import { useState } from 'react';
import Alert from '@mui/material/Alert';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';
import { transitionMappingSetAction } from '../mapping-actions';
import type { MappingSetAction, MappingSetTransition } from '../mapping-rules';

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
  /** What the reader may do now (`mappingSetNextSteps`). */
  actions: readonly MappingSetAction[];
  /** The names of the roles this set leaves without an account. */
  missingRoles: readonly string[];
  /** Offered to a person who may create sets: the way to correct an approved one. */
  mayCopy: boolean;
  contextOrganisationId?: string;
}

/** The record's header actions. Each dialog mints its own idempotency key. */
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

  const transitions = actions.filter((action) => action !== 'edit');

  const button = (action: MappingSetTransition): HeaderAction | null => {
    if (!transitions.includes(action)) return null;
    const copy = copyFor(action, code);
    return {
      id: action,
      label: copy.label,
      danger: copy.destructive,
      onSelect: () => {
        setOpen(action);
      },
    };
  };
  const edit = actions.includes('edit')
    ? { id: 'edit', label: 'Edit', href: `/accounting/mapping-sets/${setId}/edit` }
    : null;
  const copy = mayCopy
    ? {
        id: 'copy',
        label: 'Copy to a new set',
        href: `/accounting/mapping-sets/new?from=${setId}`,
      }
    : null;
  const secondary = edit ?? button('return') ?? copy;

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
      <HeaderActions
        subject={code}
        primary={button('submit') ?? button('approve')}
        secondary={secondary}
        more={[secondary === copy ? null : copy, button('cancel'), button('retire')].filter(
          (item) => item !== null,
        )}
      />
      {transitions.map(dialog)}
    </>
  );
}
