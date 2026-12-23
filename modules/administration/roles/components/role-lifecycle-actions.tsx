'use client';

import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Link from '@mui/material/Link';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import NextLink from '@/components/navigation/next-link';
import { useToast } from '@/components/providers/toast-provider';
import { activateRole, archiveRole, deactivateRole } from '../role-actions';
import type { RoleLifecycleAction } from '../role-rules';

interface RoleLifecycleActionsProps {
  roleId: string;
  roleName: string;
  /** The edit page, when the user may edit this custom role. */
  editHref?: string;
  /** `roleStatusAction`'s result: the one status toggle on offer, if any. */
  action: RoleLifecycleAction | null;
  /** When `canArchiveRole`: the role's code, and its ACTIVE assignment count when the page knows
   * it (`role_assignment.view` tenant-wide), else null and the platform's 409 decides. */
  archive?: { roleCode: string; activeAssignments: number | null };
  /** The signed-in user holds this role (`/auth/me` roles, or one role-assignment read for a
   * DISABLED role), so deactivating it affects them. */
  heldByMe: boolean;
  /** I2: the organisation the page rendered for; forwarded to `ConfirmDialog` as a hidden field. */
  contextOrganisationId?: string;
}

/** The role record's header actions (spec §10.4, docs/ui-patterns.md): Activate, Edit, and
 * Deactivate and Archive in the menu, custom roles only. */
export function RoleLifecycleActions({
  roleId,
  roleName,
  editHref,
  action,
  archive,
  heldByMe,
  contextOrganisationId,
}: RoleLifecycleActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const deactivate = action === 'deactivate';
  const label = deactivate ? 'Deactivate' : 'Activate';
  // Archive is refused while any ACTIVE assignment remains (ADR 0035), and they are counted, not
  // distinct people (Ruling 11).
  const assigned = archive?.activeAssignments ?? 0;

  const toggle: HeaderAction | null = action && {
    id: action,
    label,
    danger: deactivate,
    onSelect: () => {
      setOpen(true);
    },
  };
  const archiveItem: HeaderAction | undefined = archive && {
    id: 'archive',
    label: 'Archive',
    danger: true,
    onSelect: () => {
      setArchiving(true);
    },
  };

  return (
    <>
      <HeaderActions
        subject={roleName}
        primary={deactivate ? null : toggle}
        secondary={editHref ? { id: 'edit', label: 'Edit', href: editHref } : null}
        more={[deactivate ? toggle : null, archiveItem].filter((item) => !!item)}
      />
      {action && (
        <ConfirmDialog
          // One dialog per action (08's per-action dialogs): when refresh() swaps the action, the
          // closing dialog unmounts instead of repainting mid-fade with the other action's copy.
          key={action}
          open={open}
          tone={deactivate ? 'error' : 'primary'}
          title={`${label} ${roleName}?`}
          description={
            deactivate
              ? `Everyone holding this role loses its permissions until it is activated again. Their assignments stay.${
                  heldByMe ? ' You hold this role yourself, so you lose them too.' : ''
                }`
              : 'Everyone assigned this role gets its permissions again.'
          }
          confirmLabel={label}
          action={deactivate ? deactivateRole : activateRole}
          contextOrganisationId={contextOrganisationId}
          onClose={() => {
            setOpen(false);
          }}
          onSuccess={() => {
            setOpen(false);
            notify(deactivate ? 'Role deactivated' : 'Role activated');
          }}
        >
          <input type="hidden" name="roleId" value={roleId} />
        </ConfirmDialog>
      )}
      {archive && (
        <ConfirmDialog
          open={archiving}
          tone="error"
          title={`Archive ${roleName}?`}
          description={`Archiving is final. The role can't be edited, activated or assigned again, and its code ${archive.roleCode} stays reserved.`}
          confirmLabel="Archive"
          confirmDisabled={assigned > 0}
          action={archiveRole}
          contextOrganisationId={contextOrganisationId}
          onClose={() => {
            setArchiving(false);
          }}
          onSuccess={() => {
            setArchiving(false);
            notify('Role archived');
          }}
        >
          {assigned > 0 && (
            <Alert severity="warning">
              {assigned === 1
                ? 'This role still has 1 active assignment. Revoke it first.'
                : `This role still has ${assigned} active assignments. Revoke them first.`}{' '}
              <Link
                component={NextLink}
                href={`/admin/roles/${roleId}/assignments`}
                // A link inside a sentence must not rely on colour alone (WCAG 1.4.1, axe link-in-text-block).
                underline="always"
                // The layout keeps this component mounted across tabs: close as it navigates.
                onClick={() => {
                  setArchiving(false);
                }}
              >
                View assignments
              </Link>
            </Alert>
          )}
          <input type="hidden" name="roleId" value={roleId} />
        </ConfirmDialog>
      )}
    </>
  );
}
