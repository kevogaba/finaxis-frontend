import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import type { GlAccount } from './chart-contract';

const ACTIONS = ['edit', 'submit', 'approve', 'reject', 'deactivate', 'cancel'] as const;
export type AccountAction = (typeof ACTIONS)[number];

/** The actions that carry a reason on the wire and in the dialog (contract B.1, B.3). */
export const REASON_REQUIRED: readonly AccountAction[] = ['reject', 'deactivate', 'cancel'];

/** The statuses each action needs (`GlAccountStatus`). */
const STATUSES: Record<AccountAction, readonly string[]> = {
  // An active account can still change its name, description and monetary flag (contract B.3).
  edit: ['DRAFT', 'ACTIVE'],
  submit: ['DRAFT'],
  approve: ['PENDING_APPROVAL'],
  reject: ['PENDING_APPROVAL'],
  deactivate: ['ACTIVE'],
  cancel: ['DRAFT'],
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

/** Whether the account's status lets `action` run, whoever asks. */
export function accountStatusAllows(
  account: Pick<GlAccount, 'status'>,
  action: AccountAction,
): boolean {
  return STATUSES[action].includes(account.status);
}

/**
 * What the holder may do to `account` now: its status allows it, and the action's code and its
 * views are held tenant-wide (ADR 0030, BG-33). A branch-scope grant does not count: the chart is
 * tenant-wide, so the platform checks these codes tenant-wide.
 */
export function availableAccountActions(
  holder: PermissionHolder,
  account: Pick<GlAccount, 'status'>,
): AccountAction[] {
  return ACTIONS.filter(
    (action) =>
      accountStatusAllows(account, action) &&
      canAllTenantWide(holder, withViews([PERMISSION[action]])),
  );
}

/** POST /gl-accounts checks `gl_account.create` and its view tenant-wide. */
export function canCreateAccount(holder: PermissionHolder): boolean {
  return canAllTenantWide(holder, withViews(['gl_account.create']));
}

/** Whether a read's problem code names a missing account (`404 accounting.gl_account_not_found`). */
export function isAccountNotFound(code: string | null): boolean {
  return code === 'accounting.gl_account_not_found' || code === 'resource_not_found';
}
