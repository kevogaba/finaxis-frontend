'use client';

import { useState } from 'react';
import TextField from '@mui/material/TextField';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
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
  /** How many journals its posting wrote, all reversed together. */
  postingJournals: number;
  /** The posting-date rule (R7): the field's bounds, or the business-date sentence. */
  date: ReversalDateRule;
  /** The organisation the page rendered for, sent with the submit. */
  contextOrganisationId: string;
}

/**
 * Reverse (R5 to R9), rendered only where the journal can be reversed now: a dialog that asks for a reason (and, with the
 * prior-period permission, an optional posting date). The server action is bound here; the dialog
 * keeps its input and key after a named failure, and a success toasts and refreshes the record.
 */
export function ReverseJournalButton({
  journalId,
  entryNumber,
  postingJournals,
  date,
  contextOrganisationId,
}: ReverseJournalButtonProps) {
  const notify = useToast();
  const [open, setOpen] = useState(false);

  const businessDate =
    date.businessDate === null ? null : formatBusinessDate(toWireDate(date.businessDate), 'short');
  const dateSentence =
    businessDate === null
      ? "It is dated today's business date."
      : `It is dated today's business date (${businessDate}).`;
  const base =
    postingJournals > 1
      ? `This posting covers more than one branch, so its ${String(postingJournals)} journals are reversed together, each by an equal and opposite journal in its own branch. A journal is reversed only once.`
      : BASE_DESCRIPTION;
  const description = date.field ? base : `${base} ${dateSentence}`;

  return (
    <>
      <HeaderActions
        subject={`Journal ${entryNumber}`}
        secondary={{
          id: 'reverse',
          label: 'Reverse',
          danger: true,
          onSelect: () => {
            setOpen(true);
          },
        }}
      />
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
