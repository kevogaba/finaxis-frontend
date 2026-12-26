import { canTenantWide, type PermissionHolder } from '@/auth/permissions';

/** The share products, their terms, and who proposes and decides them. All three are checked
 * tenant-wide: a product has no branch. */
export const SHARE_PRODUCT_VIEW = 'share_product.view';
export const SHARE_PRODUCT_PROPOSE = 'share_product.propose';
export const SHARE_PRODUCT_APPROVE = 'share_product.approve';

/** Whether the holder sees the Shares workspace: a read of one of its pages. */
export const holdsSharesAccess = (holder: PermissionHolder): boolean =>
  canTenantWide(holder, SHARE_PRODUCT_VIEW);
