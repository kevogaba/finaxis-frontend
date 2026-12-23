'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import AutorenewOutlined from '@mui/icons-material/AutorenewOutlined';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { rotateDataKey } from '../data-key-actions';
import { DATA_KEY_REASON_MAX } from '../data-key-form-rules';

interface RotateDataKeyActionProps {
  tenantId: string;
  /** The institution's display name: the dialog says which institution it rotates. */
  tenantName: string;
  /** The version that is active now; rotation retires it to decrypt only. */
  activeVersion: number;
  /** From `rotateOffer`: when false, the button is disabled and the reason is said under it. */
  enabled: boolean;
  reason: string | null;
  /** The organisation the page rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/**
 * "Rotate key". The dialog says what rotation does to each version and which institution it acts on.
 * A blocked rotation stays visible and disabled, with its reason as text (a disabled button takes no
 * focus, so the reason is not a tooltip).
 */
export function RotateDataKeyAction({
  tenantId,
  tenantName,
  activeVersion,
  enabled,
  reason,
  contextOrganisationId,
}: RotateDataKeyActionProps) {
  const [open, setOpen] = useState(false);
  const reasonId = `rotate-key-reason-${tenantId}`;
  const next = activeVersion + 1;

  return (
    <Box sx={{ display: 'grid', gap: 1, justifyItems: 'end' }}>
      <Button
        variant="contained"
        startIcon={<AutorenewOutlined />}
        disabled={!enabled}
        aria-describedby={reason === null ? undefined : reasonId}
        onClick={() => {
          setOpen(true);
        }}
      >
        Rotate key
      </Button>
      {reason !== null && (
        <Typography id={reasonId} variant="caption" sx={{ color: 'text.secondary' }}>
          {reason}
        </Typography>
      )}
      <ReasonDialog
        open={open}
        title={`Rotate the key for ${tenantName}?`}
        description={`Rotation makes version ${next} the active key and retires version ${activeVersion} to decrypt only. Stored values are re-encrypted under version ${next} in the background; version ${activeVersion} stays until they are. The reason is kept in the audit record.`}
        confirmLabel="Rotate key"
        reason="required"
        reasonMinLength={1}
        reasonMaxLength={DATA_KEY_REASON_MAX}
        reasonLabel="Reason for rotating"
        action={rotateDataKey}
        contextOrganisationId={contextOrganisationId}
        onClose={() => {
          setOpen(false);
        }}
        // A success redirects to the tab, which names the new and retired versions, so the dialog
        // only closes if the action ever answers ok without navigating.
        onSuccess={() => {
          setOpen(false);
        }}
        fields={() => <input type="hidden" name="tenantId" value={tenantId} />}
      />
    </Box>
  );
}
