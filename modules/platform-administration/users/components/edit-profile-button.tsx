'use client';

import { useState } from 'react';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import EditOutlined from '@mui/icons-material/EditOutlined';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { updateProfile } from '../account-actions';
import {
  DISPLAY_NAME_MAX,
  DISPLAY_NAME_MIN,
  PHONE_HELPER,
  PROFILE_DESCRIPTION,
} from '../account-rules';

interface EditProfileButtonProps {
  userId: string;
  userName: string;
  /** The profile as the page read it: each field opens on it, and only a change is sent. */
  displayName: string;
  /** `null`: no phone recorded; the field opens empty. */
  phone: string | null;
  /** I2: the organisation the page rendered for; forwarded to the dialog as a hidden field. */
  contextOrganisationId?: string;
}

/** The account record's Edit profile (BG-17): the display name and the phone, two fields, so
 * ReasonDialog's `useActionState` with native constraints and no reason (AGENTS.md). */
export function EditProfileButton({
  userId,
  userName,
  displayName,
  phone,
  contextOrganisationId,
}: EditProfileButtonProps) {
  const notify = useToast();
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <Button
        variant="outlined"
        startIcon={<EditOutlined />}
        onClick={() => {
          setOpen(true);
        }}
      >
        Edit profile
      </Button>
      <ReasonDialog
        open={open}
        title={`Edit ${userName}'s profile`}
        description={PROFILE_DESCRIPTION}
        confirmLabel="Save"
        reason="none"
        action={updateProfile}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          close();
          notify('Profile updated');
        }}
        fields={(fieldErrors) => (
          <>
            <input type="hidden" name="userId" value={userId} />
            <input type="hidden" name="currentDisplayName" value={displayName} />
            <input type="hidden" name="currentPhone" value={phone ?? ''} />
            <TextField
              name="displayName"
              label="Display name"
              required
              defaultValue={displayName}
              error={Boolean(fieldErrors.displayName)}
              helperText={fieldErrors.displayName}
              slotProps={{
                htmlInput: { minLength: DISPLAY_NAME_MIN, maxLength: DISPLAY_NAME_MAX },
              }}
            />
            <TextField
              name="phone"
              label="Phone"
              type="tel"
              defaultValue={phone ?? ''}
              error={Boolean(fieldErrors.phone)}
              helperText={fieldErrors.phone ?? PHONE_HELPER}
              slotProps={{
                htmlInput: { pattern: '\\+[1-9][0-9]{1,14}', maxLength: 16, autoComplete: 'tel' },
              }}
            />
          </>
        )}
      />
    </>
  );
}
