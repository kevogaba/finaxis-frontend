'use client';

import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { resetPlatformSetting, updatePlatformSetting } from '../platform-setting-actions';
import { RETENTION_MAX_DAYS, RETENTION_MIN_DAYS } from '../platform-setting-rules';

interface PlatformSettingActionsProps {
  tenantId: string;
  /** The stored period, or null while unset. */
  days: string | null;
  /** Only while a value is stored. */
  reset: boolean;
  /** I2: the organisation the page rendered for. */
  contextOrganisationId?: string;
}

/** Edit (Days and an optional Reason) and Reset to default for the audit retention period. */
export function PlatformSettingActions({
  tenantId,
  days,
  reset,
  contextOrganisationId,
}: PlatformSettingActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<'edit' | 'reset' | null>(null);
  const close = () => {
    setOpen(null);
  };
  const editRef = useRef<HTMLButtonElement | null>(null);
  const previousReset = useRef<boolean | null>(null);

  // I3 (as the tenant SettingActions): a successful Reset flips `reset` to false, which unmounts the
  // Reset button and its dialog, so focus would fall to <body>. Edit takes it on a real true->false.
  useEffect(() => {
    const wasReset = previousReset.current;
    previousReset.current = reset;
    if (wasReset === true && !reset && document.activeElement === document.body) {
      editRef.current?.focus();
    }
  }, [reset]);

  const tenantField = <input type="hidden" name="tenantId" value={tenantId} />;

  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
      <Button
        variant="outlined"
        size="small"
        ref={editRef}
        onClick={() => {
          setOpen('edit');
        }}
      >
        Edit
      </Button>
      {reset && (
        <Button
          size="small"
          onClick={() => {
            setOpen('reset');
          }}
        >
          Reset to default
        </Button>
      )}
      <ReasonDialog
        open={open === 'edit'}
        title="Edit audit retention"
        description="The new period is stored for this institution. It applies only where the platform has turned the retention job on."
        confirmLabel="Save"
        reason="optional"
        action={updatePlatformSetting}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          close();
          notify('Audit retention updated', 'success');
        }}
        fields={(fieldErrors) => (
          <>
            {tenantField}
            <TextField
              name="value"
              label="Days"
              type="number"
              required
              defaultValue={days ?? ''}
              error={Boolean(fieldErrors.value)}
              helperText={fieldErrors.value ?? `${RETENTION_MIN_DAYS} to ${RETENTION_MAX_DAYS}`}
              slotProps={{
                htmlInput: { min: RETENTION_MIN_DAYS, max: RETENTION_MAX_DAYS, step: 1 },
              }}
            />
          </>
        )}
      />
      {reset && (
        <ReasonDialog
          open={open === 'reset'}
          title="Reset audit retention?"
          description="The stored period is removed, so the institution's audit records are kept for good again."
          confirmLabel="Reset to default"
          reason="optional"
          action={resetPlatformSetting}
          contextOrganisationId={contextOrganisationId}
          onClose={close}
          onSuccess={() => {
            close();
            notify('Audit retention reset to default', 'success');
          }}
          fields={() => tenantField}
        />
      )}
    </Box>
  );
}
