'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import TextField from '@mui/material/TextField';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { FormAction } from '@/lib/api/action-result';
import { APPROVAL_REMARK } from '@/modules/administration/approvals/approval-copy';
import {
  approveTenant,
  deprovisionTenant,
  reactivateTenant,
  rejectTenant,
  returnTenant,
  submitTenant,
  suspendTenant,
} from '../tenant-actions';
import type { TenantLifecycleAction } from '../tenant-rules';

type DialogAction = Exclude<TenantLifecycleAction, 'amend'>;

interface ActionCopy {
  label: string;
  title: string;
  description: string;
  /** `null`: the endpoint reads no body (contract §E.2), so a ConfirmDialog without a reason. */
  reason: 'optional' | 'required' | null;
  /** The reason field's label and helper text, when not "Reason" (Approve's remark, Return's
   * "What needs to change"). */
  reasonLabel?: string;
  reasonHelperText?: string;
  /** Irreversible: an error-toned dialog. */
  destructive: boolean;
  success: string;
  action: FormAction;
}

function copyFor(id: DialogAction, name: string): ActionCopy {
  switch (id) {
    case 'submit':
      return {
        label: 'Submit for approval',
        title: `Submit ${name} for approval?`,
        description:
          'A different platform administrator must approve it. Approval provisions the institution and invites its first administrator.',
        reason: null,
        destructive: false,
        success: 'Submitted for approval',
        action: submitTenant,
      };
    case 'approve':
      return {
        label: 'Approve',
        title: `Approve ${name}?`,
        description:
          "Approval activates the institution, creates its head office and default roles, and queues its first administrator's account. Someone who created or submitted the request can't approve it.",
        reason: 'optional',
        ...APPROVAL_REMARK,
        destructive: false,
        success: 'Approved. Provisioning is queued.',
        action: approveTenant,
      };
    case 'return':
      // Platform #181 (BG-01): the recoverable decision, so never error-toned.
      return {
        label: 'Return for changes',
        title: `Return ${name} for changes?`,
        description:
          'It goes back to draft. The requester sees your reason and can amend and resubmit it.',
        reason: 'required',
        reasonLabel: 'What needs to change',
        destructive: false,
        success: 'Returned for changes',
        action: returnTenant,
      };
    case 'reject':
      return {
        label: 'Reject',
        title: `Reject ${name}?`,
        description:
          "Rejecting is permanent: the request can't be resubmitted, and its tenant code stays taken.",
        reason: 'required',
        destructive: true,
        success: 'Request rejected',
        action: rejectTenant,
      };
    case 'suspend':
      return {
        label: 'Suspend',
        title: `Suspend ${name}?`,
        description: 'Nobody can work in a suspended institution until it is reactivated.',
        reason: 'required',
        destructive: false,
        success: 'Institution suspended',
        action: suspendTenant,
      };
    case 'reactivate':
      return {
        label: 'Reactivate',
        title: `Reactivate ${name}?`,
        description: 'Members can work in the institution again.',
        reason: 'optional',
        destructive: false,
        success: 'Institution reactivated',
        action: reactivateTenant,
      };
    case 'deprovision':
      return {
        label: 'Deprovision',
        title: `Deprovision ${name}?`,
        description:
          'Deprovisioning is permanent. Nobody can work in the institution afterwards, and its assignments are revoked.',
        reason: 'required',
        destructive: true,
        success: 'Institution deprovisioned',
        action: deprovisionTenant,
      };
  }
}

interface TenantLifecycleActionsProps {
  tenantId: string;
  tenantName: string;
  /** Typed back before a deprovision (CRITICAL, spec §11.2). */
  tenantCode: string;
  actions: readonly TenantLifecycleAction[];
  /** I2: the organisation the page rendered for. */
  contextOrganisationId?: string;
}

const PRIMARY: readonly TenantLifecycleAction[] = ['submit', 'approve', 'reactivate'];
const SECONDARY: readonly TenantLifecycleAction[] = ['amend', 'return'];
/** They end or undo the institution: red, and last in the menu. */
const DANGER: readonly TenantLifecycleAction[] = ['reject', 'suspend', 'deprovision'];

/** The record header's lifecycle (spec §11.2): availability comes from `tenantActions`. */
export function TenantLifecycleActions({
  tenantId,
  tenantName,
  tenantCode,
  actions,
  contextOrganisationId,
}: TenantLifecycleActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<DialogAction | null>(null);

  const items = actions.map((id): HeaderAction =>
    id === 'amend'
      ? { id, label: 'Amend draft', href: `/platform-admin/tenants/${tenantId}/amend` }
      : {
          id,
          label: copyFor(id, tenantName).label,
          danger: DANGER.includes(id),
          onSelect: () => {
            setOpen(id);
          },
        },
  );
  const pick = (ids: readonly string[]) => items.find((item) => ids.includes(item.id));
  const dialogActions = actions.filter((id): id is DialogAction => id !== 'amend');

  return (
    <>
      <HeaderActions
        subject={tenantName}
        primary={pick(PRIMARY)}
        secondary={pick(SECONDARY)}
        more={items.filter((item) => item.danger)}
      />
      {dialogActions.map((id) => {
        const copy = copyFor(id, tenantName);
        const close = () => {
          setOpen(null);
        };
        const succeed = () => {
          setOpen(null);
          notify(copy.success);
        };
        if (copy.reason === null) {
          return (
            <ConfirmDialog
              key={id}
              open={open === id}
              title={copy.title}
              description={copy.description}
              confirmLabel={copy.label}
              action={copy.action}
              contextOrganisationId={contextOrganisationId}
              onClose={close}
              onSuccess={succeed}
            >
              <input type="hidden" name="tenantId" value={tenantId} />
            </ConfirmDialog>
          );
        }
        return (
          <ReasonDialog
            key={id}
            open={open === id}
            title={copy.title}
            description={copy.description}
            confirmLabel={copy.label}
            reason={copy.reason}
            reasonLabel={copy.reasonLabel}
            reasonHelperText={copy.reasonHelperText}
            tone={copy.destructive ? 'error' : undefined}
            action={copy.action}
            contextOrganisationId={contextOrganisationId}
            onClose={close}
            onSuccess={succeed}
            fields={(fieldErrors) => (
              <>
                <input type="hidden" name="tenantId" value={tenantId} />
                {id === 'deprovision' && (
                  <>
                    <input type="hidden" name="tenantCode" value={tenantCode} />
                    <TextField
                      name="confirmCode"
                      label={
                        <>
                          Type{' '}
                          <Box component="code" sx={{ fontFamily: 'monospace', fontWeight: 700 }}>
                            {tenantCode}
                          </Box>{' '}
                          to confirm
                        </>
                      }
                      required
                      error={Boolean(fieldErrors.confirmCode)}
                      helperText={fieldErrors.confirmCode ?? 'The tenant code, exactly as shown.'}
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
