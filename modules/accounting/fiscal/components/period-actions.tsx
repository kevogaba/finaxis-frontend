'use client';

import { useId, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { BlockedButton } from '@/components/data-display/blocked-button';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';
import { periodTransitionAction } from '../fiscal-actions';
import type { PeriodAction } from '../fiscal-rules';

/** A period action the holder may take, and whether the period's state lets it run now (R10). */
export interface PeriodActionView {
  action: PeriodAction;
  allowed: boolean;
  /** Why it is blocked: shown under the disabled button. */
  reason?: string;
}

interface PeriodActionsProps {
  periodId: string;
  /** Named by each dialog's title. */
  periodName: string;
  /** Each action the holder may see, in the order shown. */
  actions: readonly PeriodActionView[];
  /** The organisation the page rendered for (sent with each submit). */
  contextOrganisationId?: string;
}

interface ActionCopy {
  label: string;
  title: string;
  description: string;
  success: string;
  tone: 'primary' | 'error';
}

/** Open takes no reason (ConfirmDialog); the rest need one (ReasonDialog). */
const DESTRUCTIVE: readonly PeriodAction[] = ['lock'];

function copyFor(action: PeriodAction, name: string): ActionCopy {
  const tone = DESTRUCTIVE.includes(action) ? 'error' : 'primary';
  switch (action) {
    case 'open':
      return {
        label: 'Open period',
        title: `Open ${name}?`,
        description: 'Postings dated in this period become possible.',
        success: 'Period opened',
        tone,
      };
    case 'close':
      return {
        label: 'Close period',
        title: `Close ${name}?`,
        description: 'Posting into this period stops. A different person can reopen it.',
        success: 'Period closed',
        tone,
      };
    case 'requestClose':
      return {
        label: 'Request close',
        title: `Ask to close ${name}?`,
        description: 'A different person approves or rejects the request.',
        success: 'Close requested',
        tone,
      };
    case 'reopen':
      return {
        label: 'Reopen period',
        title: `Reopen ${name}?`,
        description: 'Posting into this period becomes possible again.',
        success: 'Period reopened',
        tone,
      };
    case 'lock':
      return {
        label: 'Lock period',
        title: `Lock ${name} for good?`,
        description: 'A locked period can never be reopened.',
        success: 'Period locked',
        tone,
      };
  }
}

/** The close-before-end checkbox a close or a close request carries (`closeBeforePeriodEnd`). */
function CloseBeforeEndField({ message }: { message: string | undefined }) {
  const helperId = useId();
  return (
    <FormControl error={Boolean(message)}>
      <FormControlLabel
        label="Close before the period ends"
        control={
          <Checkbox
            name="closeBeforePeriodEnd"
            slotProps={{
              input: {
                'aria-invalid': message ? true : undefined,
                'aria-describedby': message ? helperId : undefined,
              },
            }}
          />
        }
      />
      {message && <FormHelperText id={helperId}>{message}</FormHelperText>}
    </FormControl>
  );
}

/**
 * The period record's action bar. Each action confirms in a dialog that mints its own idempotency
 * key and keeps the typed reason after a failure; a blocked action stays visible, disabled, with
 * its reason. Its Server Action is bound here, so no function crosses from a Server Component.
 */
export function PeriodActions({
  periodId,
  periodName,
  actions,
  contextOrganisationId,
}: PeriodActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<PeriodAction | null>(null);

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
        {actions.map((view) =>
          view.allowed ? (
            <Button
              key={view.action}
              variant={DESTRUCTIVE.includes(view.action) ? 'outlined' : 'contained'}
              color={DESTRUCTIVE.includes(view.action) ? 'error' : 'primary'}
              onClick={() => {
                setOpen(view.action);
              }}
            >
              {copyFor(view.action, periodName).label}
            </Button>
          ) : (
            <BlockedButton
              key={view.action}
              label={copyFor(view.action, periodName).label}
              reason={view.reason ?? ''}
            />
          ),
        )}
      </Box>
      {actions.map((view) => {
        const action = view.action;
        const copy = copyFor(action, periodName);
        const bound = (previous: ActionResult | null, formData: FormData) =>
          periodTransitionAction(periodId, action, previous, formData);
        const onSuccess = () => {
          setOpen(null);
          notify(copy.success);
        };
        const onClose = () => {
          setOpen(null);
        };
        if (action === 'open') {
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
        const hasCheckbox = action === 'close' || action === 'requestClose';
        return (
          <ReasonDialog
            key={action}
            open={open === action}
            title={copy.title}
            description={copy.description}
            confirmLabel={copy.label}
            reason="required"
            action={bound}
            tone={copy.tone === 'error' ? 'error' : 'default'}
            fields={
              hasCheckbox
                ? (fieldErrors) => (
                    <CloseBeforeEndField message={fieldErrors.closeBeforePeriodEnd} />
                  )
                : undefined
            }
            onClose={onClose}
            onSuccess={onSuccess}
            contextOrganisationId={contextOrganisationId}
          />
        );
      })}
    </>
  );
}
