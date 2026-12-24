'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';
import { rerunFailedJob, rerunFailedJobKind } from '../failed-job-actions';
import { rerunKindMessage } from '../failed-job-rules';

export interface FailedJobRowActionsProps {
  jobId: string;
  kind: string;
  kindLabel: string;
  failedAtLabel: string;
  /** The organisation the page rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

const FIX_FIRST = 'If the cause is still there, it fails again after about three days of retries.';

/** Runs one failed job again, or every failed job of its kind. Both take a reason, for the audit. */
export function FailedJobRowActions({
  jobId,
  kind,
  kindLabel,
  failedAtLabel,
  contextOrganisationId,
}: FailedJobRowActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<'job' | 'kind' | null>(null);
  const close = () => {
    setOpen(null);
  };
  const runKind = async (previous: ActionResult | null, formData: FormData) => {
    const result = await rerunFailedJobKind(previous, formData);
    if (result.ok) notify(rerunKindMessage(result), result.more ? 'warning' : 'success');
    return result;
  };

  return (
    <Box sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end', whiteSpace: 'nowrap' }}>
      <Button
        size="small"
        aria-label={`Run again: ${kindLabel}, failed ${failedAtLabel}`}
        onClick={() => {
          setOpen('job');
        }}
      >
        Run again
      </Button>
      <Button
        size="small"
        aria-label={`Run all of this kind: ${kindLabel}, from the job that failed ${failedAtLabel}`}
        onClick={() => {
          setOpen('kind');
        }}
      >
        Run all of this kind
      </Button>
      <ReasonDialog
        open={open === 'job'}
        title="Run this job again?"
        description={`${kindLabel}, failed ${failedAtLabel}. It first checks what is already done. ${FIX_FIRST}`}
        confirmLabel="Run again"
        reason="required"
        action={rerunFailedJob}
        contextOrganisationId={contextOrganisationId}
        fields={() => <input type="hidden" name="jobId" value={jobId} />}
        onClose={close}
        onSuccess={() => {
          close();
          notify('Job queued to run again');
        }}
      />
      <ReasonDialog
        open={open === 'kind'}
        title="Run every failed job of this kind?"
        description={`${kindLabel}: up to 1,000 failed jobs across all institutions, the latest first. Each first checks what is already done. ${FIX_FIRST}`}
        confirmLabel="Run all"
        reason="required"
        action={runKind}
        contextOrganisationId={contextOrganisationId}
        fields={() => <input type="hidden" name="kind" value={kind} />}
        onClose={close}
        onSuccess={close}
      />
    </Box>
  );
}
