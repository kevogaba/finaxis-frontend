'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';

/** One decision as the record offers it: its dialog, its action, and why it is blocked if it is. */
export interface DecisionAct {
  kind: string;
  label: string;
  title: string;
  description: string;
  success: string;
  destructive: boolean;
  /** Asks for a required reason (a rejection). */
  needsReason: boolean;
  blockedReason: string | null;
  action: (previous: ActionResult | null, formData: FormData) => Promise<ActionResult>;
}

interface DecisionActionsProps {
  acts: readonly DecisionAct[];
  /** The hidden field that names the record, such as `rateId`. */
  idField: string;
  recordId: string;
  /** The organisation the record rendered for: sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/**
 * A record's decisions. A blocked one stays visible, disabled, with its reason under the buttons (in
 * text, not a tooltip: a disabled button takes no focus). Shared by rates and tolerances.
 */
export function DecisionActions({
  acts,
  idField,
  recordId,
  contextOrganisationId,
}: DecisionActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<string | null>(null);
  // Each distinct reason is said once, and describes every button it blocks.
  const reasons = [
    ...new Set(acts.flatMap((act) => (act.blockedReason === null ? [] : [act.blockedReason]))),
  ];
  const reasonId = (reason: string) => `decision-reason-${reasons.indexOf(reason)}`;
  const close = () => {
    setOpen(null);
  };

  return (
    <Box sx={{ p: 4.5, display: 'grid', gap: 2 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        {acts.map((act, index) => (
          <Button
            key={act.kind}
            variant={index === 0 && !act.destructive ? 'contained' : 'outlined'}
            color={act.destructive ? 'error' : 'primary'}
            disabled={act.blockedReason !== null}
            aria-describedby={act.blockedReason === null ? undefined : reasonId(act.blockedReason)}
            onClick={() => {
              setOpen(act.kind);
            }}
          >
            {act.label}
          </Button>
        ))}
      </Box>
      {reasons.map((reason) => (
        <Typography
          key={reason}
          id={reasonId(reason)}
          variant="body2"
          sx={{ color: 'text.secondary', textAlign: 'right' }}
        >
          {reason}
        </Typography>
      ))}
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
        return act.needsReason ? (
          <ReasonDialog
            key={act.kind}
            {...shared}
            tone={act.destructive ? 'error' : 'default'}
            reason="required"
            reasonLabel="Reason for rejecting"
            reasonMinLength={1}
            fields={() => idInput}
          />
        ) : (
          <ConfirmDialog key={act.kind} {...shared} tone={act.destructive ? 'error' : 'primary'}>
            {idInput}
          </ConfirmDialog>
        );
      })}
    </Box>
  );
}
