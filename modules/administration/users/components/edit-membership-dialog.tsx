'use client';

import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { useToast } from '@/components/providers/toast-provider';
import { updateMembership } from '../membership-actions';
import { EDITABLE_MEMBERSHIP_TYPES, type EditableMembershipType } from '../user-contract';
import { EDIT_MEMBERSHIP_DESCRIPTION, type SelectOption } from '../user-rules';

/** What the dialog edits, as the record's layout read it. */
export interface MembershipEdit {
  /** The membership as the page read it: each field opens on it, and only a change is sent. */
  membershipType: EditableMembershipType;
  primaryBranchId: string | null;
  /** The Primary branch options besides None, the current one included (the page adds it when the
   * ACTIVE branches it read don't hold it). */
  branches: readonly SelectOption[];
  /** Under the Primary branch field: what it is, and how much of the institution is listed. */
  branchHint: string;
}

interface EditMembershipDialogProps extends MembershipEdit {
  open: boolean;
  onClose: () => void;
  membershipId: string;
  userName: string;
  /** I2: the organisation the page rendered for; forwarded to the dialog as a hidden field. */
  contextOrganisationId?: string;
}

/** The user record's Edit membership (BG-17): the type and the primary branch, two fields, so
 * ReasonDialog's `useActionState` with native constraints and no reason (AGENTS.md). Its own
 * membership included: the platform has no self rule here. */
export function EditMembershipDialog({
  open,
  onClose,
  membershipId,
  userName,
  membershipType,
  primaryBranchId,
  branches,
  branchHint,
  contextOrganisationId,
}: EditMembershipDialogProps) {
  const notify = useToast();
  return (
    <ReasonDialog
      open={open}
      title={`Edit ${userName}'s membership`}
      description={EDIT_MEMBERSHIP_DESCRIPTION}
      confirmLabel="Save"
      reason="none"
      action={updateMembership}
      contextOrganisationId={contextOrganisationId}
      onClose={onClose}
      onSuccess={() => {
        onClose();
        notify('Membership updated');
      }}
      fields={(fieldErrors) => (
        <>
          <input type="hidden" name="membershipId" value={membershipId} />
          <input type="hidden" name="currentMembershipType" value={membershipType} />
          <input type="hidden" name="currentPrimaryBranchId" value={primaryBranchId ?? ''} />
          <TextField
            select
            name="membershipType"
            label="Membership type"
            required
            defaultValue={membershipType}
            error={Boolean(fieldErrors.membershipType)}
            helperText={fieldErrors.membershipType}
          >
            {EDITABLE_MEMBERSHIP_TYPES.map((type) => (
              <MenuItem key={type} value={type}>
                {humanizeEnum(type)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            name="primaryBranchId"
            label="Primary branch"
            defaultValue={primaryBranchId ?? ''}
            error={Boolean(fieldErrors.primaryBranchId)}
            helperText={fieldErrors.primaryBranchId ?? branchHint}
            // None shows its word, not a blank field; the theme always shrinks the label above.
            slotProps={{ select: { displayEmpty: true } }}
          >
            <MenuItem value="">None</MenuItem>
            {branches.map((branch) => (
              <MenuItem key={branch.id} value={branch.id}>
                {branch.label}
              </MenuItem>
            ))}
          </TextField>
        </>
      )}
    />
  );
}
