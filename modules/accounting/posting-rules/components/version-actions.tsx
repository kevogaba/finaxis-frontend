'use client';

import { useState } from 'react';
import Alert from '@mui/material/Alert';
import TextField from '@mui/material/TextField';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';
import {
  approveRuleVersionAction,
  rejectOrCancelRuleVersionAction,
  retireRuleVersionAction,
} from '../posting-rule-actions';
import type { VersionAction, VersionDialogAction } from '../posting-rule-rules';

interface Copy {
  label: string;
  title: string;
  description: string;
  success: string;
  destructive: boolean;
}

function copyFor(action: VersionDialogAction, number: number, effect: string): Copy {
  const version = `version ${String(number)}`;
  switch (action) {
    case 'approve':
      return {
        label: 'Approve',
        title: `Approve ${version}?`,
        description: effect,
        success: 'Version approved',
        destructive: false,
      };
    case 'reject':
      return {
        label: 'Return to draft',
        title: `Return ${version} to draft?`,
        description: 'Its author can change it and submit it again. They will see your reason.',
        success: 'Returned to draft',
        destructive: false,
      };
    case 'cancel':
      return {
        label: 'Cancel draft',
        title: `Cancel ${version}?`,
        description: "The draft closes and can't be reopened. A new version can then be started.",
        success: 'Draft cancelled',
        destructive: true,
      };
    case 'retire':
      return {
        label: 'Retire',
        title: `Retire ${version}?`,
        description:
          "After the last day, nothing answers this event until another version starts, so its postings are refused. This can't be undone, and the last day can't be changed later.",
        success: 'Version retired',
        destructive: true,
      };
  }
}

interface VersionActionsProps {
  version: { id: string; ruleId: string; number: number; rowVersion: number };
  actions: readonly VersionAction[];
  /** What approving does, in one or two sentences. */
  approvalEffect: string;
  /** What an approver should weigh: a date the platform will refuse, a role with no check. */
  approvalWarnings: readonly string[];
  /** ISO: the earliest last day a retirement can take, when it is known. */
  earliestLastDay: string;
  /** The version whose legs start the next one; absent when this person can't start one. */
  copyHref?: string;
  previewHref: string;
  contextOrganisationId?: string;
}

/** The record's header actions. Each dialog mints its own idempotency key. The platform names nobody on
 * a version, so an action its author can't take is refused in the dialog, with the reason. */
export function VersionActions({
  version,
  actions,
  approvalEffect,
  approvalWarnings,
  earliestLastDay,
  copyHref,
  previewHref,
  contextOrganisationId,
}: VersionActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<VersionDialogAction | null>(null);
  const base = `/accounting/posting-rules/${version.ruleId}/versions/${version.id}`;

  const link = (action: VersionAction, label: string, href: string): HeaderAction | null =>
    actions.includes(action) ? { id: action, label, href } : null;
  const button = (action: VersionDialogAction): HeaderAction | null => {
    if (!actions.includes(action)) return null;
    const copy = copyFor(action, version.number, approvalEffect);
    return {
      id: action,
      label: copy.label,
      danger: copy.destructive,
      onSelect: () => {
        setOpen(action);
      },
    };
  };
  const preview = { id: 'preview', label: 'Preview', href: previewHref };
  const next = copyHref
    ? { id: 'next-version', label: 'Start the next version from this', href: copyHref }
    : null;
  const secondary = link('edit', 'Edit', `${base}/edit`) ?? button('reject') ?? preview;

  const run = (action: VersionDialogAction, previous: ActionResult | null, formData: FormData) => {
    formData.set('rowVersion', String(version.rowVersion));
    switch (action) {
      case 'approve':
        return approveRuleVersionAction(version.id, previous, formData);
      case 'retire':
        return retireRuleVersionAction(version.id, previous, formData);
      case 'reject':
      case 'cancel':
        return rejectOrCancelRuleVersionAction(version.id, action, previous, formData);
    }
  };

  const fieldsOf = (action: VersionDialogAction) => {
    if (action === 'approve' && approvalWarnings.length > 0) {
      return function Warnings() {
        return approvalWarnings.map((warning) => (
          <Alert key={warning} severity="warning">
            {warning}
          </Alert>
        ));
      };
    }
    if (action === 'retire') {
      return function LastDay(fieldErrors: Partial<Record<string, string>>) {
        return (
          <TextField
            type="date"
            name="effectiveTo"
            label="Last day in force"
            required
            defaultValue={earliestLastDay}
            error={Boolean(fieldErrors.effectiveTo)}
            helperText={
              fieldErrors.effectiveTo ??
              "On or after both the business date and the version's first day."
            }
            slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: earliestLastDay } }}
          />
        );
      };
    }
    return undefined;
  };

  return (
    <>
      <HeaderActions
        subject={`Version ${String(version.number)}`}
        primary={link('submit', 'Submit for approval', `${base}/submit`) ?? button('approve')}
        secondary={secondary}
        more={[
          secondary === preview ? null : preview,
          next,
          button('cancel'),
          button('retire'),
        ].filter((item) => item !== null)}
      />
      {actions.map((action) => {
        if (action === 'edit' || action === 'submit') return null;
        const copy = copyFor(action, version.number, approvalEffect);
        return (
          <ReasonDialog
            key={action}
            open={open === action}
            title={copy.title}
            description={copy.description}
            confirmLabel={copy.label}
            reason={action === 'approve' ? 'optional' : 'required'}
            tone={copy.destructive ? 'error' : 'default'}
            fields={fieldsOf(action)}
            action={(previous, formData) => run(action, previous, formData)}
            onClose={() => {
              setOpen(null);
            }}
            onSuccess={() => {
              setOpen(null);
              notify(copy.success);
            }}
            contextOrganisationId={contextOrganisationId}
          />
        );
      })}
    </>
  );
}
