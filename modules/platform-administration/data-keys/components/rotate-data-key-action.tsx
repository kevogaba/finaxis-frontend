'use client';

import { useState } from 'react';
import Button from '@mui/material/Button';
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
  /** The organisation the page rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/**
 * "Rotate key". The dialog says what rotation does to each version and which institution it acts on.
 */
export function RotateDataKeyAction({
  tenantId,
  tenantName,
  activeVersion,
  contextOrganisationId,
}: RotateDataKeyActionProps) {
  const [open, setOpen] = useState(false);
  const next = activeVersion + 1;

  return (
    <>
      <Button
        variant="contained"
        startIcon={<AutorenewOutlined />}
        onClick={() => {
          setOpen(true);
        }}
      >
        Rotate key
      </Button>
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
    </>
  );
}
