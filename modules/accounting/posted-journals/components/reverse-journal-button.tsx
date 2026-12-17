'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import TextField from '@mui/material/TextField';
import { BlockedButton } from '@/components/data-display/blocked-button';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import NextLink from '@/components/navigation/next-link';
import { useToast } from '@/components/providers/toast-provider';
import { toWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate } from '@/lib/format';
import type { ReversalDateRule } from '../posted-rules';
import { reverseJournalAction } from '../reversal-actions';

const DATE_HELPER =
  "Blank: today's business date. A date before it posts to an earlier period, which must still be open.";
const BASE_DESCRIPTION =
  'An equal and opposite journal is posted to the same branch. The original stays as it is, and a journal is reversed only once.';

export interface ReverseJournalButtonProps {
  journalId: string;
  /** Named in the dialog's title. */
  entryNumber: string;
  /** The reversal as the context allows it (R5, R6). */
  state: { allowed: boolean; reason?: string; changeBranch?: boolean };
  /** The posting-date rule (R7): the field's bounds, or the business-date sentence. */
  date: ReversalDateRule;
  /** The organisation the page rendered for, sent with the submit. */
  contextOrganisationId: string;
}

/**
 * Reverse (R5 to R9). Blocked with its sentence, or a dialog that asks for a reason (and, with the
 * prior-period permission, an optional posting date). The server action is bound here; the dialog
 * keeps its input and key after a named failure, and a success toasts and refreshes the record.
 */
export function ReverseJournalButton({
  journalId,
  entryNumber,
  state,
  date,
  contextOrganisationId,
}: ReverseJournalButtonProps) {
  const notify = useToast();
  const [open, setOpen] = useState(false);

  if (!state.allowed) {
    return (
      <Box sx={{ display: 'grid', gap: 0.5, justifyItems: 'start' }}>
        <BlockedButton label="Reverse" reason={state.reason ?? ''} />
        {state.changeBranch && (
          <Link component={NextLink} href="/select-context" variant="body2">
            Change branch
          </Link>
        )}
      </Box>
    );
  }

  const businessDate =
    date.businessDate === null ? null : formatBusinessDate(toWireDate(date.businessDate), 'short');
  const dateSentence =
    businessDate === null
      ? "It is dated today's business date."
      : `It is dated today's business date (${businessDate}).`;
  const description = date.field ? BASE_DESCRIPTION : `${BASE_DESCRIPTION} ${dateSentence}`;

  return (
    <>
      <Button
        variant="outlined"
        color="error"
        onClick={() => {
          setOpen(true);
        }}
      >
        Reverse
      </Button>
      <ReasonDialog
        open={open}
        title={`Reverse journal ${entryNumber}?`}
        description={description}
        confirmLabel="Reverse journal"
        reason="required"
        reasonLabel="Reason for the reversal"
        reasonHelperText="Becomes the reversal's narrative."
        action={reverseJournalAction.bind(null, journalId)}
        tone="error"
        onClose={() => {
          setOpen(false);
        }}
        onSuccess={() => {
          setOpen(false);
          notify('Journal reversed');
        }}
        contextOrganisationId={contextOrganisationId}
        {...(date.field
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
                    htmlInput: { min: date.min, max: date.max ?? undefined },
                  }}
                />
              ),
            }
          : {})}
      />
    </>
  );
}
