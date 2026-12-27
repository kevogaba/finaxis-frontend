import { canAnywhere, canTenantWide, type PermissionHolder } from '@/auth/permissions';

/** The institution's bank accounts and floats, and the layouts of their files. Checked tenant-wide:
 * neither is read at a branch. */
export const SETTLEMENT_ACCOUNT_VIEW = 'settlement_account.view';
export const SETTLEMENT_ACCOUNT_PROPOSE = 'settlement_account.propose';
export const SETTLEMENT_ACCOUNT_APPROVE = 'settlement_account.approve';
export const FILE_PROFILE_MANAGE = 'file_profile.manage';

/** Tills and vaults, their days and the cash between them, all checked at the till's branch. */
export const TILL_VIEW = 'till.view';
export const TILL_MANAGE = 'till.manage';
export const TILL_SESSION_SUPERVISE = 'till_session.supervise';

/** The Payments reads a grant at one branch opens too. */
export const PAYMENTS_ANY_BRANCH_CODES: readonly string[] = [TILL_VIEW];

export const viewsTills = (holder: PermissionHolder): boolean => canAnywhere(holder, TILL_VIEW);
export const viewsSettlementAccounts = (holder: PermissionHolder): boolean =>
  canTenantWide(holder, SETTLEMENT_ACCOUNT_VIEW);

/** Whether the holder sees the Payments workspace: a read of one of its pages. */
export const holdsPaymentsAccess = (holder: PermissionHolder): boolean =>
  viewsTills(holder) || viewsSettlementAccounts(holder);

/** Where the workspace opens, for a holder `holdsPaymentsAccess` admits. */
export const paymentsLanding = (holder: PermissionHolder): string =>
  viewsTills(holder) ? '/payments/tills' : '/payments/accounts';
