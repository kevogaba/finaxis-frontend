'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { BlockedButton } from '@/components/data-display/blocked-button';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import NextLink from '@/components/navigation/next-link';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';
import { amendOpeningBatchAction, openingTransitionAction } from '../opening-actions';
import type { OpeningTransition } from '../opening-failures';
import type { OpeningAction, OpeningActionView } from '../opening-rules';
import { OpeningDetailFields } from './opening-detail-fields';

const LABELS: Readonly<Record<OpeningAction, string>> = {
  editLines: 'Edit lines',
  importLines: 'Import CSV',
  editDetails: 'Edit details',
  submit: 'Submit for approval',
  cancel: 'Cancel batch',
  cancelStranded: 'Cancel abandoned draft',
  approve: 'Approve and post',
  reject: 'Reject',
  reverse: 'Reverse batch',
};

const PRIMARY: readonly OpeningAction[] = ['submit', 'approve'];
const DESTRUCTIVE: readonly OpeningAction[] = ['cancel', 'cancelStranded', 'reverse'];

/** What the platform checks at submit and not before, so nobody is surprised by it (contract 6). */
const SUBMIT_CHECKS = [
  'Debits and credits are equal in the functional currency.',
  "The opening date is before the business date, in a fiscal period that's open.",
  'If the lines cover more than one branch, there is an active inter-branch account.',
  "No line is on a control account. Those need detail from a sub-ledger, which isn't available yet.",
  'No other journal has been posted. Opening balances come first.',
];

const APPROVE_NOTICE =
  'Approving posts the journals straight away, one for each branch. The only way to undo it is to reverse the whole batch, and only until another journal is posted.';

interface OpeningActionBarProps {
  batchId: string;
  /** Sent with submit and approve, so content newer than the page isn't acted on unseen. */
  rowVersion: number;
  actions: readonly OpeningActionView[];
  /** The draft's details as Edit details opens them; the date is ISO. */
  details: { openingDate: string; description: string };
  contextOrganisationId?: string;
}

/**
 * The record's actions. Each opens a dialog that mints its own idempotency key and keeps what was
 * typed after a refusal; one that can't be taken stays, disabled, with its reason.
 */
export function OpeningActionBar({
  batchId,
  rowVersion,
  actions,
  details,
  contextOrganisationId,
}: OpeningActionBarProps) {
  const notify = useToast();
  const [open, setOpen] = useState<OpeningAction | null>(null);
  const has = (action: OpeningAction) =>
    actions.some((view) => view.action === action && view.allowed);

  const shared = (action: OpeningAction, success: string) => ({
    open: open === action,
    onClose: () => {
      setOpen(null);
    },
    onSuccess: () => {
      setOpen(null);
      notify(success);
    },
    contextOrganisationId,
  });
  const transition =
    (action: OpeningTransition) => (previous: ActionResult | null, formData: FormData) => {
      formData.set('rowVersion', String(rowVersion));
      return openingTransitionAction(batchId, action, previous, formData);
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
        {actions.map(({ action, allowed, reason }) => {
          if (!allowed) {
            return <BlockedButton key={action} label={LABELS[action]} reason={reason ?? ''} />;
          }
          if (action === 'editLines' || action === 'importLines') {
            return (
              <Button
                key={action}
                component={NextLink}
                href={`/accounting/opening-balances/${batchId}/${action === 'editLines' ? 'lines' : 'import'}`}
                variant="outlined"
              >
                {LABELS[action]}
              </Button>
            );
          }
          return (
            <Button
              key={action}
              variant={PRIMARY.includes(action) ? 'contained' : 'outlined'}
              color={DESTRUCTIVE.includes(action) ? 'error' : 'primary'}
              onClick={() => {
                setOpen(action);
              }}
            >
              {LABELS[action]}
            </Button>
          );
        })}
      </Box>
      {has('editDetails') && (
        <ReasonDialog
          {...shared('editDetails', 'Details saved')}
          title="Edit details"
          description="Change the opening date or the description. The lines stay as they are."
          confirmLabel="Save details"
          reason="none"
          fields={(fieldErrors) => (
            <>
              <input type="hidden" name="rowVersion" value={rowVersion} />
              <OpeningDetailFields fieldErrors={fieldErrors} initial={details} />
            </>
          )}
          action={(previous, formData) => amendOpeningBatchAction(batchId, previous, formData)}
        />
      )}
      {has('submit') && (
        <ConfirmDialog
          {...shared('submit', 'Submitted for approval')}
          title="Submit for approval?"
          description="Someone else then approves or rejects it. You can't change or withdraw it while it waits."
          confirmLabel="Submit for approval"
          action={transition('submit')}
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
      {has('approve') && (
        <ReasonDialog
          {...shared('approve', 'Approved and posted')}
          title="Approve and post?"
          description="These become the balances your books start from."
          notice={APPROVE_NOTICE}
          confirmLabel="Approve and post"
          reason="optional"
          reasonLabel="Note (optional)"
          action={transition('approve')}
        />
      )}
      {has('reject') && (
        <ReasonDialog
          {...shared('reject', 'Rejected')}
          title="Reject these opening balances?"
          description="They go back to the person who prepared them as a draft, with your reason. The lines are kept."
          confirmLabel="Reject"
          reason="required"
          reasonLabel="What needs to change"
          action={transition('reject')}
        />
      )}
      {has('cancel') && (
        <ReasonDialog
          {...shared('cancel', 'Batch cancelled')}
          title="Cancel this batch?"
          description="A cancelled batch can't be used again. You can then start new opening balances."
          confirmLabel="Cancel batch"
          reason="optional"
          tone="error"
          action={transition('cancel')}
        />
      )}
      {has('cancelStranded') && (
        <ReasonDialog
          {...shared('cancelStranded', 'Draft cancelled')}
          title="Cancel this abandoned draft?"
          description="Use this only when the person who prepared it can no longer finish it. A cancelled batch can't be used again."
          confirmLabel="Cancel draft"
          reason="required"
          tone="error"
          action={transition('cancelStranded')}
        />
      )}
      {has('reverse') && (
        <ReasonDialog
          {...shared('reverse', 'Batch reversed')}
          title="Reverse the whole batch?"
          description="Every journal this batch posted is reversed on the opening date. This can't be undone, but you can then start new opening balances."
          confirmLabel="Reverse batch"
          reason="required"
          reasonLabel="Reason for the reversal"
          reasonHelperText="It becomes the narrative of the reversal journals. It isn't shown on this page."
          tone="error"
          action={transition('reverse')}
        />
      )}
    </>
  );
}
