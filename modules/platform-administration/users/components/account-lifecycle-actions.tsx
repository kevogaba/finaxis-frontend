'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import TextField from '@mui/material/TextField';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { FormAction } from '@/lib/api/action-result';
import { deactivateAccount, reactivateAccount, suspendAccount } from '../account-actions';
import type { AccountAction } from '../account-rules';
import { EditProfileDialog } from './edit-profile-dialog';

interface ActionCopy {
  label: string;
  title: string;
  description: string;
  reason: 'optional' | 'required';
  /** Irreversible: an alertdialog. */
  destructive: boolean;
  success: string;
  action: FormAction;
}

/** Every copy names the whole platform: the account is global, never one institution's (Ruling 5). */
function copyFor(id: AccountAction, name: string): ActionCopy {
  switch (id) {
    case 'suspend':
      return {
        label: 'Suspend account',
        title: `Suspend ${name}'s account?`,
        description:
          "This suspends their sign-in account on the whole platform: they can't sign in to any institution they belong to until a platform administrator reactivates it.",
        reason: 'required',
        destructive: false,
        success: 'Account suspended',
        action: suspendAccount,
      };
    case 'reactivate':
      return {
        label: 'Reactivate account',
        title: `Reactivate ${name}'s account?`,
        description:
          'They can sign in again to every institution where their membership is active.',
        reason: 'optional',
        destructive: false,
        success: 'Account reactivated',
        action: reactivateAccount,
      };
    case 'deactivate':
      return {
        label: 'Deactivate account',
        title: `Deactivate ${name}'s account?`,
        description:
          "This is permanent: the platform can't reactivate a deactivated account. They lose access to every institution they belong to, and their role assignments are revoked.",
        reason: 'required',
        destructive: true,
        success: 'Account deactivated',
        action: deactivateAccount,
      };
  }
}

interface AccountLifecycleActionsProps {
  userId: string;
  /** For the dialog titles. */
  userName: string;
  /** Typed back to confirm a deactivate. */
  username: string;
  /** The actions open to the caller now (`accountActions`). */
  actions: readonly AccountAction[];
  /** The profile as the page read it, when the caller may edit it (`canEditProfile`). */
  profile?: { displayName: string; phone: string | null };
  /** Links to related pages: always in the menu. */
  links?: readonly HeaderAction[];
  /** I2: the organisation the page rendered for; forwarded to each dialog as a hidden field. */
  contextOrganisationId?: string;
}

/** An account's header actions (docs/ui-patterns.md): the global lifecycle and Edit profile. */
export function AccountLifecycleActions({
  userId,
  userName,
  username,
  actions,
  profile,
  links = [],
  contextOrganisationId,
}: AccountLifecycleActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<AccountAction | 'edit' | null>(null);

  const item = (id: AccountAction | 'edit', label: string) => ({
    id,
    label,
    danger: id === 'suspend' || id === 'deactivate',
    onSelect: () => {
      setOpen(id);
    },
  });
  const steps = actions.map((id) => item(id, copyFor(id, userName).label));

  return (
    <>
      <HeaderActions
        subject={userName}
        primary={steps.find((step) => step.id === 'reactivate')}
        secondary={profile && item('edit', 'Edit profile')}
        more={[...links, ...steps.filter((step) => step.danger)]}
      />
      {profile && (
        <EditProfileDialog
          open={open === 'edit'}
          userId={userId}
          userName={userName}
          displayName={profile.displayName}
          phone={profile.phone}
          contextOrganisationId={contextOrganisationId}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
      {actions.map((id) => {
        const copy = copyFor(id, userName);
        return (
          <ReasonDialog
            key={id}
            open={open === id}
            title={copy.title}
            description={copy.description}
            confirmLabel={copy.label}
            reason={copy.reason}
            tone={copy.destructive ? 'error' : 'default'}
            action={copy.action}
            contextOrganisationId={contextOrganisationId}
            onClose={() => {
              setOpen(null);
            }}
            onSuccess={() => {
              setOpen(null);
              notify(copy.success);
            }}
            fields={(fieldErrors) => (
              <>
                <input type="hidden" name="userId" value={userId} />
                {id === 'deactivate' && (
                  <>
                    <input type="hidden" name="username" value={username} />
                    <TextField
                      name="confirmUsername"
                      label={
                        <>
                          Type{' '}
                          <Box component="code" sx={{ fontFamily: 'monospace', fontWeight: 700 }}>
                            {username}
                          </Box>{' '}
                          to confirm
                        </>
                      }
                      required
                      error={Boolean(fieldErrors.confirmUsername)}
                      helperText={
                        fieldErrors.confirmUsername ?? 'Their username, exactly as shown.'
                      }
                      slotProps={{ htmlInput: { autoComplete: 'off', spellCheck: false } }}
                    />
                  </>
                )}
              </>
            )}
          />
        );
      })}
    </>
  );
}
