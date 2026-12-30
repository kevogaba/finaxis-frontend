import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { FAMILIES, familyInfo } from './families';

/** A product has no branch, so its codes are checked tenant-wide. */
const viewsProducts = (holder: PermissionHolder): boolean =>
  FAMILIES.some((family) => canTenantWide(holder, familyInfo(family).productView));

/** Whether the holder sees the workspace: a read of one of its pages. */
export const holdsDepositsAccess = (holder: PermissionHolder): boolean => viewsProducts(holder);

/** Where the workspace opens, for a holder `holdsDepositsAccess` admits. */
export const depositsLanding = (holder: PermissionHolder): string =>
  familyInfo(
    FAMILIES.find((family) => canTenantWide(holder, familyInfo(family).productView)) ?? 'savings',
  ).productsPath;
