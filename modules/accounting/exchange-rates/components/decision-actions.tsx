'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';

/** One decision open on the record: its dialog and its action. */
export interface DecisionAct {
  kind: string;
  label: string;
  title: string;
  description: string;
  success: string;
  destructive: boolean;
  /** Asks for a required reason, under this label. */
  reasonLabel?: string;
  action: (previous: ActionResult | null, formData: FormData) => Promise<ActionResult>;
}

interface DecisionActionsProps {
  /** Names the header's menu. */
  subject: string;
  /** Only what the caller may do now. */
  acts: readonly DecisionAct[];
  links?: readonly HeaderAction[];
  /** The hidden field that names the record, such as `rateId`. */
  idField: string;
  recordId: string;
  /** The organisation the record rendered for: sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/**
 * A record's header decisions: Approve is the next step, and Reject, Withdraw, Retire or Revoke is outlined.
 * Shared by exchange rates, tolerances and balance-watch thresholds.
 */
export function DecisionActions({
  subject,
  acts,
  links = [],
  idField,
  recordId,
  contextOrganisationId,
}: DecisionActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<string | null>(null);
  const close = () => {
    setOpen(null);
  };
  const actions = acts.map((act): HeaderAction => ({
    id: act.kind,
    label: act.label,
    // The acts that end something in force.
    danger: act.kind === 'retire' || act.kind === 'revoke',
    onSelect: () => {
      setOpen(act.kind);
    },
  }));
  const primary = actions.find((action) => action.id === 'approve');

  return (
    <>
      <HeaderActions
        subject={subject}
        primary={primary}
        secondary={actions.find((action) => action !== primary)}
        more={links}
      />
      {acts.map((act) => {
        const shared = {
          open: open === act.kind,
          title: act.title,
          description: act.description,
          confirmLabel: act.label,
          action: act.action,
          contextOrganisationId,
          onClose: close,
          onSuccess: () => {
            close();
            notify(act.success);
          },
        };
        const idInput = <input type="hidden" name={idField} value={recordId} />;
        return act.reasonLabel !== undefined ? (
          <ReasonDialog
            key={act.kind}
            {...shared}
            tone={act.destructive ? 'error' : 'default'}
            reason="required"
            reasonLabel={act.reasonLabel}
            reasonMinLength={1}
            fields={() => idInput}
          />
        ) : (
          <ConfirmDialog key={act.kind} {...shared} tone={act.destructive ? 'error' : 'primary'}>
            {idInput}
          </ConfirmDialog>
        );
      })}
    </>
  );
}
