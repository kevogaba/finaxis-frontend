'use client';

import { useId, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { runRevaluationAction } from '../revaluation-actions';

interface RunRevaluationProps {
  periodId: string;
  /** `31 Aug 2026`: the date every journal is posted on. */
  date: string;
  /** Balances with an adjustment to post. */
  adjusted: number;
  /** Why the run is blocked, in text under the disabled button; null when it isn't. */
  blockedReason: string | null;
  contextOrganisationId?: string;
}

/** Runs the revaluation the page previews. Success opens the run's record. */
export function RunRevaluation({
  periodId,
  date,
  adjusted,
  blockedReason,
  contextOrganisationId,
}: RunRevaluationProps) {
  const reasonId = useId();
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <Box sx={{ display: 'grid', gap: 1, justifyItems: { xs: 'start', sm: 'end' }, maxWidth: 320 }}>
      <Button
        variant="contained"
        disabled={blockedReason !== null}
        aria-describedby={blockedReason === null ? undefined : reasonId}
        onClick={() => {
          setOpen(true);
        }}
      >
        Run revaluation
      </Button>
      {blockedReason !== null && (
        <Typography
          id={reasonId}
          variant="body2"
          sx={{ color: 'text.secondary', textAlign: { sm: 'right' } }}
        >
          {blockedReason}
        </Typography>
      )}
      <ConfirmDialog
        open={open}
        title="Run this revaluation?"
        description={`This posts journals dated ${date} that adjust ${adjusted === 1 ? '1 balance' : `${adjusted} balances`}. No second person approves it. If a rate turns out to be wrong, approve a corrected closing rate and run it again.`}
        confirmLabel="Run revaluation"
        action={runRevaluationAction}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={close}
      >
        <input type="hidden" name="periodId" value={periodId} />
      </ConfirmDialog>
    </Box>
  );
}
