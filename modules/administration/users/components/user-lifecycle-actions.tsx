'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { FormAction } from '@/lib/api/action-result';
import {
  APPROVAL_REMARK,
  REJECT_AND_REVOKE_DESCRIPTION,
} from '@/modules/administration/approvals/approval-copy';
import {
  approveMembership,
  reactivateMembership,
  resendInvitation,
  retryInvitation,
  revokeMembership,
  suspendMembership,
} from '../membership-actions';
import type { UserStatus } from '../user-contract';
import type { MembershipAction } from '../user-rules';
import { EditMembershipDialog, type MembershipEdit } from './edit-membership-dialog';

interface ActionCopy {
  label: string;
  /** The dialog's confirm button, when it isn't the trigger's label. */
  confirmLabel?: string;
  title: string;
  description: string;
  /** `none`: a confirmation with no field (ConfirmDialog), for Retry and Resend, which take no
   * body (BG-11). */
  reason: 'optional' | 'required' | 'none';
  /** The reason field's label and helper text, when not "Reason" (Approve's remark). */
  reasonLabel?: string;
  reasonHelperText?: string;
  /** Destructive: an alertdialog. */
  destructive: boolean;
  success: string;
  action: FormAction;
}

function copyFor(id: MembershipAction, name: string): ActionCopy {
  switch (id) {
    case 'approve':
      return {
        label: 'Approve',
        title: `Approve ${name}?`,
        description:
          "Their membership becomes active once their sign-in identity is ready. If they don't have one yet, it is created first and the invitation is sent when it completes.",
        reason: 'optional',
        ...APPROVAL_REMARK,
        destructive: false,
        success: 'Approval recorded',
        action: approveMembership,
      };
    case 'retry':
      return {
        label: 'Retry provisioning',
        confirmLabel: 'Retry',
        title: `Retry identity provisioning for ${name}?`,
        description: "We'll ask the identity provider to create their account again.",
        reason: 'none',
        destructive: false,
        success: 'Provisioning retried',
        action: retryInvitation,
      };
    case 'resend':
      return {
        label: 'Resend invitation',
        confirmLabel: 'Resend',
        title: `Resend ${name}'s invitation?`,
        description:
          'The identity provider emails them a new link to verify their address and set a password. The link lasts 72 hours. Delivery depends on how the platform is set up.',
        reason: 'none',
        destructive: false,
        success: 'Invitation resent',
        action: resendInvitation,
      };
    case 'reject':
      return {
        label: 'Reject & revoke',
        title: `Reject and revoke ${name}?`,
        description: REJECT_AND_REVOKE_DESCRIPTION,
        reason: 'required',
        destructive: true,
        success: 'Membership revoked',
        action: revokeMembership,
      };
    case 'suspend':
      return {
        label: 'Suspend',
        title: `Suspend ${name}?`,
        description: "They can't sign in to this institution until the membership is reactivated.",
        reason: 'required',
        destructive: false,
        success: 'Membership suspended',
        action: suspendMembership,
      };
    case 'reactivate':
      return {
        label: 'Reactivate',
        title: `Reactivate ${name}?`,
        description: 'They can sign in to this institution again.',
        reason: 'optional',
        destructive: false,
        success: 'Membership reactivated',
        action: reactivateMembership,
      };
    case 'revoke':
      return {
        label: 'Revoke',
        title: `Revoke ${name}'s membership?`,
        // BG-28: a revoked member can be invited again, on the same membership.
        description: `${name} loses access to this institution, and every role and branch assignment here is revoked with it. They can be invited again later.`,
        reason: 'required',
        destructive: true,
        success: 'Membership revoked',
        action: revokeMembership,
      };
  }
}

interface UserLifecycleActionsProps {
  /** From the user read, which always carries it (BG-09). */
  membershipId: string;
  userName: string;
  /** What is open to the holder now (`openMembershipActions`). */
  actions: readonly MembershipAction[];
  /** The Edit membership dialog's values, when the holder may edit it. */
  edit?: MembershipEdit | null;
  /** The user's account status as the page rendered it. Reject & revoke sends it back so the action
   * can tell a 202 approval (user now provisioning, membership still pending) from a stale tab. */
  userStatus?: UserStatus;
  /** I2: the organisation the page rendered for; forwarded to each dialog as a hidden field. */
  contextOrganisationId?: string;
}

/** Where each action sits in the header; the rest are in the menu, the dangerous ones in red.
 * Retry provisioning takes Approve's place once creating the identity failed, never beside it. */
const PRIMARY: readonly MembershipAction[] = ['approve', 'retry', 'reactivate'];
const DANGER: readonly MembershipAction[] = ['suspend', 'revoke'];

/** The user record's header actions (spec §10.5, docs/ui-patterns.md). */
export function UserLifecycleActions({
  membershipId,
  userName,
  actions,
  edit = null,
  userStatus,
  contextOrganisationId,
}: UserLifecycleActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<MembershipAction | 'edit' | null>(null);
  const items = actions.map((id) => ({
    id,
    label: copyFor(id, userName).label,
    danger: DANGER.includes(id),
    onSelect: () => {
      setOpen(id);
    },
  }));
  const primary = items.find((item) => PRIMARY.includes(item.id));
  const reject = items.find((item) => item.id === 'reject');
  const editItem: HeaderAction | null = edit && {
    id: 'edit',
    label: 'Edit membership',
    onSelect: () => {
      setOpen('edit');
    },
  };

  return (
    <>
      <HeaderActions
        subject={userName}
        primary={primary}
        secondary={reject ?? editItem}
        more={[
          ...(reject && editItem ? [editItem] : []),
          ...items.filter((item) => item !== primary && item !== reject),
        ]}
      />
      {edit && (
        <EditMembershipDialog
          {...edit}
          open={open === 'edit'}
          onClose={() => {
            setOpen(null);
          }}
          membershipId={membershipId}
          userName={userName}
          contextOrganisationId={contextOrganisationId}
        />
      )}
      {actions.map((id) => {
        const copy = copyFor(id, userName);
        const close = () => {
          setOpen(null);
        };
        const succeed = () => {
          setOpen(null);
          notify(copy.success);
        };
        if (copy.reason === 'none') {
          return (
            <ConfirmDialog
              key={id}
              open={open === id}
              title={copy.title}
              description={copy.description}
              confirmLabel={copy.confirmLabel ?? copy.label}
              action={copy.action}
              contextOrganisationId={contextOrganisationId}
              onClose={close}
              onSuccess={succeed}
            >
              <input type="hidden" name="membershipId" value={membershipId} />
            </ConfirmDialog>
          );
        }
        return (
          <ReasonDialog
            key={id}
            open={open === id}
            title={copy.title}
            description={copy.description}
            confirmLabel={copy.confirmLabel ?? copy.label}
            reason={copy.reason}
            reasonLabel={copy.reasonLabel}
            reasonHelperText={copy.reasonHelperText}
            tone={copy.destructive ? 'error' : 'default'}
            action={copy.action}
            contextOrganisationId={contextOrganisationId}
            onClose={close}
            onSuccess={succeed}
            fields={() => (
              <>
                <input type="hidden" name="membershipId" value={membershipId} />
                {id === 'reject' && (
                  // Layer 12, P-3: the action refuses it once the membership moved on (approved
                  // with a 200, suspended) and, when this page showed a user who was not
                  // provisioning, once the user is provisioning (a 202 approval keeps the
                  // membership pending). A membership already revoked goes through, so a
                  // same-key retry replays.
                  <>
                    <input type="hidden" name="expectedStatus" value="PENDING_APPROVAL" />
                    {userStatus && (
                      <input type="hidden" name="expectedUserStatus" value={userStatus} />
                    )}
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
