'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { runRevaluationAction } from '../revaluation-actions';

interface RunRevaluationProps {
  periodId: string;
  /** `31 Aug 2026`: the date every journal is posted on. */
  date: string;
  /** Balances with an adjustment to post. */
  adjusted: number;
  contextOrganisationId?: string;
}

/** Runs the revaluation the page previews, when one can start. Success opens the run's record. */
export function RunRevaluation({
  periodId,
  date,
  adjusted,
  contextOrganisationId,
}: RunRevaluationProps) {
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <HeaderActions
        subject={`the revaluation on ${date}`}
        primary={{
          id: 'run',
          label: 'Run revaluation',
          onSelect: () => {
            setOpen(true);
          },
        }}
      />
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
    </>
  );
}
