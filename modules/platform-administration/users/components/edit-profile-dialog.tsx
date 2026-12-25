'use client';

import { useState } from 'react';
import TextField from '@mui/material/TextField';
import { PhoneField } from '@/components/data-display/phone-field';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { updateProfile } from '../account-actions';
import {
  DISPLAY_NAME_MAX,
  DISPLAY_NAME_MIN,
  PHONE_HELPER,
  PROFILE_DESCRIPTION,
} from '../account-rules';

interface EditProfileDialogProps {
  open: boolean;
  userId: string;
  userName: string;
  /** The profile as the page read it: each field opens on it, and only a change is sent. */
  displayName: string;
  /** `null`: no phone recorded; the field opens empty. */
  phone: string | null;
  /** I2: the organisation the page rendered for; forwarded to the dialog as a hidden field. */
  contextOrganisationId?: string;
  onClose: () => void;
}

/** Mounted with the dialog's form, so each opening starts on the stored phone. The person may belong
 * to several institutions, so no country is assumed for a first phone. */
function ProfilePhone({ stored, error }: { stored: string; error?: string }) {
  const [phone, setPhone] = useState(stored);
  return (
    <>
      <input type="hidden" name="phone" value={phone} />
      <PhoneField
        label="Phone"
        value={phone}
        onChange={setPhone}
        error={Boolean(error)}
        helperText={error ?? PHONE_HELPER}
      />
    </>
  );
}

/** The account record's Edit profile (BG-17): the display name and the phone, two fields, so
 * ReasonDialog's `useActionState` with native constraints and no reason (AGENTS.md). */
export function EditProfileDialog({
  open,
  userId,
  userName,
  displayName,
  phone,
  contextOrganisationId,
  onClose,
}: EditProfileDialogProps) {
  const notify = useToast();
  return (
    <ReasonDialog
      open={open}
      title={`Edit ${userName}'s profile`}
      description={PROFILE_DESCRIPTION}
      confirmLabel="Save"
      reason="none"
      action={updateProfile}
      contextOrganisationId={contextOrganisationId}
      onClose={onClose}
      onSuccess={() => {
        onClose();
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
          <ProfilePhone stored={phone ?? ''} error={fieldErrors.phone} />
        </>
      )}
    />
  );
}
