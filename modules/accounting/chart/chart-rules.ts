import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import type { GlAccount } from './chart-contract';

export type AccountAction = 'edit' | 'submit' | 'approve' | 'reject' | 'deactivate' | 'cancel';

/** The actions that carry a reason on the wire and in the dialog (contract B.1, B.3). */
export const REASON_REQUIRED: readonly AccountAction[] = ['reject', 'deactivate', 'cancel'];

/** The status an action needs (`GlAccountStatus`), and the sentence shown when it is not there. */
const STATUS_GATE: Record<AccountAction, { statuses: readonly string[]; reason: string }> = {
  // An active account can still change its name, description and monetary flag (contract B.3).
  edit: {
    statuses: ['DRAFT', 'ACTIVE'],
    reason: 'Only a draft or an active account can be edited.',
  },
  submit: { statuses: ['DRAFT'], reason: 'This account is not a draft.' },
  cancel: { statuses: ['DRAFT'], reason: 'This account is not a draft.' },
  approve: { statuses: ['PENDING_APPROVAL'], reason: 'This account is not awaiting approval.' },
  reject: { statuses: ['PENDING_APPROVAL'], reason: 'This account is not awaiting approval.' },
  deactivate: { statuses: ['ACTIVE'], reason: 'Only an active account can be deactivated.' },
};

/** The mutation code the platform checks for each action (contract B.1). */
const PERMISSION: Record<AccountAction, string> = {
  edit: 'gl_account.update',
  submit: 'gl_account.submit',
  approve: 'gl_account.approve',
  reject: 'gl_account.approve',
  deactivate: 'gl_account.deactivate',
  cancel: 'accounting_draft.cancel',
};

const PERMISSION_REASON = "Your role doesn't allow this.";

/**
 * Whether the holder may run `action` on `account`: the status gate first, then the action's code
 * and its views held tenant-wide (ADR 0030, BG-33). A branch-scope grant does not count: the chart
 * is tenant-wide, so the platform checks these codes tenant-wide.
 */
export function accountActionState(
  holder: PermissionHolder,
  account: Pick<GlAccount, 'status'>,
  action: AccountAction,
): { allowed: boolean; reason?: string } {
  const gate = STATUS_GATE[action];
  if (!gate.statuses.includes(account.status)) return { allowed: false, reason: gate.reason };
  if (!accountActionPermitted(holder, action)) {
    return { allowed: false, reason: PERMISSION_REASON };
  }
  return { allowed: true };
}

/**
 * Whether the holder holds the action's code and its views tenant-wide, whatever the status: an
 * action the holder may take but the status blocks is shown disabled with its reason, not hidden.
 */
export function accountActionPermitted(holder: PermissionHolder, action: AccountAction): boolean {
  return canAllTenantWide(holder, withViews([PERMISSION[action]]));
}

/** POST /gl-accounts checks `gl_account.create` and its view tenant-wide. */
export function canCreateAccount(holder: PermissionHolder): boolean {
  return canAllTenantWide(holder, withViews(['gl_account.create']));
}

/** Whether a read's problem code names a missing account (`404 accounting.gl_account_not_found`). */
export function isAccountNotFound(code: string | null): boolean {
  return code === 'accounting.gl_account_not_found' || code === 'resource_not_found';
}
