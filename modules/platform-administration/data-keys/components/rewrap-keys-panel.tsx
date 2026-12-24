'use client';

import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { SectionCard } from '@/components/data-display/section-card';
import type { ActionResult } from '@/lib/api/action-result';
import { rewrapDataKeys } from '../data-key-actions';
import type { KekRewrapOutcome } from '../data-key-contract';
import { DATA_KEY_REASON_MAX } from '../data-key-form-rules';
import { rewrapNotice } from '../data-key-rules';

interface RewrapKeysPanelProps {
  /** The organisation the page rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/**
 * Re-wraps every institution's data keys, one batch a press. The platform has no read of how many are
 * left, so the counts are the last batch's own and show only once one has run.
 */
export function RewrapKeysPanel({ contextOrganisationId }: RewrapKeysPanelProps) {
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<KekRewrapOutcome | null>(null);
  const notice = outcome && rewrapNotice(outcome);
  const label = notice && !notice.done ? 'Re-wrap next batch' : 'Re-wrap keys';
  const close = () => {
    setOpen(false);
  };
  const rewrap = async (previous: ActionResult | null, formData: FormData) => {
    const result = await rewrapDataKeys(previous, formData);
    if (result.ok) setOutcome({ rewrapped: result.rewrapped, remaining: result.remaining });
    return result;
  };

  return (
    <SectionCard
      title="Re-wrap data keys"
      description="Do this after the platform's key-encryption key has been changed in the configuration."
      actions={
        <Button
          variant="contained"
          onClick={() => {
            setOpen(true);
          }}
        >
          {label}
        </Button>
      }
    >
      <Box sx={{ display: 'grid', gap: 3, p: 4 }}>
        <Typography variant="body2">
          Each institution&apos;s data key is stored wrapped by the key-encryption key. Re-wrapping
          moves those keys from an earlier key-encryption key to the current one. It covers every
          institution, one batch at a time, and changes no stored data.
        </Typography>
        <Typography variant="body2">
          Keep the earlier key-encryption key in the configuration until no keys remain. Without it,
          the keys that still use it can&apos;t be read.
        </Typography>
        <Box role="status">
          {notice && (
            <Alert role="presentation" severity={notice.done ? 'success' : 'warning'}>
              {notice.message}
            </Alert>
          )}
        </Box>
      </Box>
      <ReasonDialog
        open={open}
        title={`${label}?`}
        description="This re-wraps one batch of keys across all institutions. If any key in the batch can't be re-wrapped, none of them are. The reason is kept in the audit record."
        confirmLabel={label}
        reason="required"
        reasonMinLength={1}
        reasonMaxLength={DATA_KEY_REASON_MAX}
        reasonLabel="Reason for re-wrapping"
        action={rewrap}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={close}
      />
    </SectionCard>
  );
}
