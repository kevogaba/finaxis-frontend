'use client';

import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { destroyDataKeyVersion } from '../data-key-actions';
import { DATA_KEY_REASON_MAX } from '../data-key-form-rules';

interface DestroyDataKeyActionProps {
  tenantId: string;
  /** The institution's display name: the dialog says whose key it destroys. */
  tenantName: string;
  version: number;
  /** Whether this version can be destroyed now; without it the row offers nothing. */
  destroyable: boolean;
  /** The organisation the page rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/**
 * "Destroy" on a retired version. It can't be undone, so the version number is typed again. Rendered
 * on every row, so that when a destroy takes the button away the focus can move to the table.
 */
export function DestroyDataKeyAction({
  tenantId,
  tenantName,
  version,
  destroyable,
  contextOrganisationId,
}: DestroyDataKeyActionProps) {
  const notify = useToast();
  const [open, setOpen] = useState(false);
  const cellRef = useRef<HTMLDivElement>(null);
  const destroyed = useRef(false);

  useEffect(() => {
    if (destroyable || !destroyed.current) return;
    destroyed.current = false;
    cellRef.current?.closest<HTMLElement>('[role="region"]')?.focus();
  }, [destroyable]);

  return (
    <Box ref={cellRef}>
      {destroyable && (
        <Button
          size="small"
          color="error"
          aria-label={`Destroy version ${version}`}
          onClick={() => {
            setOpen(true);
          }}
        >
          Destroy
        </Button>
      )}
      <ReasonDialog
        open={open}
        tone="error"
        title={`Destroy version ${version} for ${tenantName}?`}
        description={`This can't be undone. Anything still encrypted under version ${version} can never be read again. The version stays listed as Destroyed, and the reason is kept in the audit record.`}
        confirmLabel="Destroy version"
        reason="required"
        reasonMinLength={1}
        reasonMaxLength={DATA_KEY_REASON_MAX}
        reasonLabel="Reason for destroying"
        action={destroyDataKeyVersion}
        contextOrganisationId={contextOrganisationId}
        onClose={() => {
          setOpen(false);
        }}
        onSuccess={() => {
          destroyed.current = true;
          setOpen(false);
          notify(`Version ${version} destroyed`);
        }}
        fields={(fieldErrors) => (
          <>
            <input type="hidden" name="tenantId" value={tenantId} />
            <input type="hidden" name="version" value={version} />
            <TextField
              name="confirmation"
              label={`Type ${version} to confirm`}
              required
              autoComplete="off"
              error={Boolean(fieldErrors.confirmation)}
              helperText={fieldErrors.confirmation}
              slotProps={{ htmlInput: { inputMode: 'numeric' } }}
            />
          </>
        )}
      />
    </Box>
  );
}
