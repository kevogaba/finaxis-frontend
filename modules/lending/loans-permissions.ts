import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { PRODUCTS_PATH } from './products/loan-product-rules';

/** A loan product has no branch, so its codes are checked tenant-wide. */
const viewsProducts = (holder: PermissionHolder): boolean =>
  canTenantWide(holder, 'loan_product.view');

/** Whether the holder sees the workspace: a read of one of its pages. */
export const holdsLoansAccess = (holder: PermissionHolder): boolean => viewsProducts(holder);

/** Where the workspace opens, for a holder `holdsLoansAccess` admits. */
export const loansLanding = (): string => PRODUCTS_PATH;
