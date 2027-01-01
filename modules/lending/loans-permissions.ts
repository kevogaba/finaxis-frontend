import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { CAPITAL_PATH, viewsCapital } from './capital/capital-rules';
import { INSIDERS_PATH, viewsInsiders } from './insiders/insider-rules';
import { POLICIES_PATH, viewsPolicies } from './policies/policy-rules';
import { PRODUCTS_PATH } from './products/loan-product-rules';

/** The pages the workspace can open on, in order of preference, each with who may read it. */
const PAGES: readonly { path: string; views: (holder: PermissionHolder) => boolean }[] = [
  // A loan product has no branch, so its codes are checked tenant-wide.
  { path: PRODUCTS_PATH, views: (holder) => canTenantWide(holder, 'loan_product.view') },
  { path: POLICIES_PATH, views: viewsPolicies },
  { path: INSIDERS_PATH, views: viewsInsiders },
  { path: CAPITAL_PATH, views: viewsCapital },
];

/** Whether the holder sees the workspace: a read of one of its pages. */
export const holdsLoansAccess = (holder: PermissionHolder): boolean =>
  PAGES.some((page) => page.views(holder));

/** Where the workspace opens, for a holder `holdsLoansAccess` admits. */
export const loansLanding = (holder: PermissionHolder): string =>
  PAGES.find((page) => page.views(holder))?.path ?? PRODUCTS_PATH;
