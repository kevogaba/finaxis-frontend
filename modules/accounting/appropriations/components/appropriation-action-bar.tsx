'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';
import { toWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate } from '@/lib/format';
import type { ReversalDateRule } from '../../posted-journals/posted-rules';
import { appropriationTransitionAction } from '../appropriation-actions';
import type { AppropriationAction, AppropriationTransition } from '../appropriation-rules';

const LABELS: Readonly<Record<AppropriationTransition, string>> = {
  submit: 'Submit for approval',
  cancel: 'Cancel draft',
  cancelStranded: 'Cancel abandoned draft',
  approve: 'Approve and post',
  reject: 'Reject',
  reverse: 'Reverse appropriation',
};

/** What the platform checks at submit and not before, so nobody is surprised by it. */
const SUBMIT_CHECKS = [
  "This year's surplus hasn't been appropriated already.",
  'The statutory reserve gets at least the minimum your regulator sets.',
  'The transfers take no more than retained earnings holds.',
  "The year's surplus is read again, so a change since you saved the draft counts.",
];

const DATE_HELPER =
  "Blank: today's business date. A date before it posts to an earlier period, which must still be open.";

interface AppropriationActionBarProps {
  appropriationId: string;
  /** Sent with submit, approve and reject, so content newer than the page isn't acted on unseen. */
  rowVersion: number;
  /** What the reader may do now (`appropriationNextSteps`). */
  actions: readonly AppropriationAction[];
  reversalDate: ReversalDateRule;
  contextOrganisationId?: string;
}

/**
 * The record's header actions. Each opens a dialog that mints its own idempotency key and keeps
 * what was typed after a refusal.
 */
export function AppropriationActionBar({
  appropriationId,
  rowVersion,
  actions,
  reversalDate,
  contextOrganisationId,
}: AppropriationActionBarProps) {
  const notify = useToast();
  const [open, setOpen] = useState<AppropriationTransition | null>(null);
  const has = (action: AppropriationTransition) => actions.includes(action);
  const button = (action: AppropriationTransition): HeaderAction | null =>
    has(action)
      ? {
          id: action,
          label: LABELS[action],
          danger: ['cancel', 'cancelStranded', 'reverse'].includes(action),
          onSelect: () => {
            setOpen(action);
          },
        }
      : null;
  const shared = (action: AppropriationTransition, success: string) => ({
    open: open === action,
    onClose: () => {
      setOpen(null);
    },
    onSuccess: () => {
      setOpen(null);
      notify(success);
    },
    contextOrganisationId,
    action: (previous: ActionResult | null, formData: FormData) => {
      formData.set('rowVersion', String(rowVersion));
      return appropriationTransitionAction(appropriationId, action, previous, formData);
    },
  });
  const today =
    reversalDate.businessDate === null
      ? "today's business date"
      : `today's business date (${formatBusinessDate(toWireDate(reversalDate.businessDate), 'short')})`;

  return (
    <>
      <HeaderActions
        subject="this appropriation"
        primary={button('submit') ?? button('approve')}
        secondary={button('reject') ?? button('reverse')}
        more={[button('cancel'), button('cancelStranded')].filter((item) => item !== null)}
      />
      {has('submit') && (
        <ConfirmDialog
          {...shared('submit', 'Submitted for approval')}
          title="Submit for approval?"
          description="Someone else then approves or rejects it. You can't change or withdraw it while it waits."
          confirmLabel="Submit for approval"
        >
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              These are checked now:
            </Typography>
            <Box component="ul" sx={{ m: 0, mt: 1, pl: 4, display: 'grid', gap: 1 }}>
              {SUBMIT_CHECKS.map((check) => (
                <Typography key={check} component="li" variant="body2">
                  {check}
                </Typography>
              ))}
            </Box>
          </Box>
        </ConfirmDialog>
      )}
      {has('cancel') && (
        <ReasonDialog
          {...shared('cancel', 'Draft cancelled')}
          title="Cancel this draft?"
          description="A cancelled appropriation can't be used again. You can start a new one for the same year."
          confirmLabel="Cancel draft"
          reason="optional"
          tone="error"
        />
      )}
      {has('cancelStranded') && (
        <ReasonDialog
          {...shared('cancelStranded', 'Draft cancelled')}
          title="Cancel this abandoned draft?"
          description="Use this only when the person who prepared it can no longer finish it. A cancelled appropriation can't be used again, but someone can start a new one for the same year."
          confirmLabel="Cancel draft"
          reason="required"
          tone="error"
        />
      )}
      {has('approve') && (
        <ReasonDialog
          {...shared('approve', 'Approved and posted')}
          title="Approve and post?"
          description="The transfers move out of retained earnings on the posting date."
          notice="Approving posts the journal straight away. The year can't be reopened after that unless this appropriation is reversed."
          confirmLabel="Approve and post"
          reason="optional"
          reasonLabel="Note (optional)"
        />
      )}
      {has('reject') && (
        <ReasonDialog
          {...shared('reject', 'Rejected')}
          title="Reject this appropriation?"
          description="It goes back to the person who prepared it as a draft, with your reason."
          confirmLabel="Reject"
          reason="required"
          reasonLabel="What needs to change"
        />
      )}
      {has('reverse') && (
        <ReasonDialog
          {...shared('reverse', 'Appropriation reversed')}
          title="Reverse this appropriation?"
          description={`An equal and opposite journal puts the transfers back into retained earnings${
            reversalDate.field ? '' : `, dated ${today}`
          }. This can't be undone, but you can then prepare a new one for the year.`}
          confirmLabel="Reverse appropriation"
          reason="required"
          reasonLabel="Reason for the reversal"
          reasonHelperText="Becomes the reversal journal's narrative."
          tone="error"
          {...(reversalDate.field
            ? {
                fields: (fieldErrors: Partial<Record<string, string>>) => (
                  <TextField
                    name="postingDate"
                    label="Posting date"
                    type="date"
                    helperText={fieldErrors.postingDate ?? DATE_HELPER}
                    error={Boolean(fieldErrors.postingDate)}
                    slotProps={{
                      inputLabel: { shrink: true },
                      htmlInput: { min: reversalDate.min, max: reversalDate.max ?? undefined },
                    }}
                  />
                ),
              }
            : {})}
        />
      )}
    </>
  );
}
