import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { isActor } from '../people';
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

type Deciding = Pick<GlAccount, 'status' | 'createdBy' | 'submittedBy' | 'approvedBy'>;

export const NOT_THE_AUTHOR = 'Only the person who created this draft can edit and submit it.';

/** Why the platform refuses `action` to this caller whatever they hold, or `null`. */
function refusedToCaller(account: Deciding, action: AccountAction, callerId: string) {
  switch (action) {
    case 'edit':
    case 'submit':
      // An active account is edited by anyone who holds the code.
      return account.status === 'DRAFT' && !isActor(callerId, account.createdBy)
        ? NOT_THE_AUTHOR
        : null;
    case 'approve':
      return isActor(callerId, account.createdBy, account.submittedBy)
        ? 'You created or submitted this account, so a different person must approve it.'
        : null;
    case 'deactivate':
      return isActor(callerId, account.approvedBy)
        ? 'You approved this account, so a different person must deactivate it.'
        : null;
    default:
      return null;
  }
}

/**
 * What the holder may do to `account` now: its status allows it, the action's code and its views
 * are held tenant-wide (ADR 0030, BG-33), and it is not theirs to leave to someone else. `note` says
 * why, for an action they hold. A branch-scope grant does not count: the chart is tenant-wide.
 */
export function accountNextSteps(
  holder: PermissionHolder,
  account: Deciding,
  callerId: string,
): { actions: AccountAction[]; note?: string } {
  const held = ACTIONS.filter(
    (action) =>
      accountStatusAllows(account, action) &&
      canAllTenantWide(holder, withViews([PERMISSION[action]])),
  );
  const refusal = (action: AccountAction) => refusedToCaller(account, action, callerId);
  const [note] = held.flatMap((action) => refusal(action) ?? []);
  return {
    actions: held.filter((action) => refusal(action) === null),
    ...(note === undefined ? {} : { note }),
  };
}

/** POST /gl-accounts checks `gl_account.create` and its view tenant-wide. */
export function canCreateAccount(holder: PermissionHolder): boolean {
  return canAllTenantWide(holder, withViews(['gl_account.create']));
}

/** Whether a read's problem code names a missing account (`404 accounting.gl_account_not_found`). */
export function isAccountNotFound(code: string | null): boolean {
  return code === 'accounting.gl_account_not_found' || code === 'resource_not_found';
}
