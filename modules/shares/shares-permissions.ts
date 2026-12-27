import { canAnywhere, canTenantWide, type PermissionHolder } from '@/auth/permissions';

/** The share products, their terms, and who proposes and decides them. All three are checked
 * tenant-wide: a product has no branch. */
export const SHARE_PRODUCT_VIEW = 'share_product.view';
export const SHARE_PRODUCT_PROPOSE = 'share_product.propose';
export const SHARE_PRODUCT_APPROVE = 'share_product.approve';

/** Members' share accounts, read at the account's branch. */
export const SHARE_ACCOUNT_VIEW = 'share_account.view';
export const SHARE_MOVEMENT_POST = 'share_movement.post';
export const SHARE_MOVEMENT_REVERSE = 'share_movement.reverse';
export const SHARE_TRANSFER_REQUEST = 'share_transfer.request';
export const SHARE_TRANSFER_APPROVE = 'share_transfer.approve';
export const SHARE_OFFSET_REQUEST = 'share_offset.request';
export const SHARE_OFFSET_APPROVE = 'share_offset.approve';

/** Dividends, all checked tenant-wide: a dividend is the institution's. */
export const DIVIDEND_VIEW = 'dividend.view';
export const DIVIDEND_PREPARE = 'dividend.prepare';
export const DIVIDEND_APPROVE = 'dividend.approve';

/** The reads a BRANCH grant at any branch opens (BG-03). */
export const SHARES_ANY_BRANCH_CODES: readonly string[] = [SHARE_ACCOUNT_VIEW];

export const viewsShareAccounts = (holder: PermissionHolder): boolean =>
  canAnywhere(holder, SHARE_ACCOUNT_VIEW);

/** Whether the holder sees the Shares workspace: a read of one of its pages. */
export const holdsSharesAccess = (holder: PermissionHolder): boolean =>
  viewsShareAccounts(holder) ||
  canTenantWide(holder, DIVIDEND_VIEW) ||
  canTenantWide(holder, SHARE_PRODUCT_VIEW);

/** Where the workspace opens. For a holder `holdsSharesAccess` admits, so the last needs no check. */
export const sharesLanding = (holder: PermissionHolder): string => {
  if (viewsShareAccounts(holder)) return '/shares/accounts';
  return canTenantWide(holder, DIVIDEND_VIEW) ? '/shares/dividends' : '/shares/products';
};
