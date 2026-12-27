import { canTenantWide, type PermissionHolder } from '@/auth/permissions';

/** The institution's bank accounts and floats, and the layouts of their files. Checked tenant-wide:
 * neither is read at a branch. */
export const SETTLEMENT_ACCOUNT_VIEW = 'settlement_account.view';
export const SETTLEMENT_ACCOUNT_PROPOSE = 'settlement_account.propose';
export const SETTLEMENT_ACCOUNT_APPROVE = 'settlement_account.approve';
export const FILE_PROFILE_MANAGE = 'file_profile.manage';

/** Whether the holder sees the Payments workspace: a read of one of its pages. */
export const holdsPaymentsAccess = (holder: PermissionHolder): boolean =>
  canTenantWide(holder, SETTLEMENT_ACCOUNT_VIEW);

/** Where the workspace opens, for a holder `holdsPaymentsAccess` admits. */
export const paymentsLanding = (): string => '/payments/accounts';
