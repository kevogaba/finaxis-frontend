import { canAnywhere, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { FAMILIES, familyInfo, type DepositFamily } from './families';

/** The reads a BRANCH grant at any branch opens (BG-03): the accounts of either family. */
export const DEPOSITS_ANY_BRANCH_CODES: readonly string[] = FAMILIES.map(
  (family) => familyInfo(family).accountView,
);

/** Accounts are read at their branch, so a grant at any branch opens them. */
export const viewsAccounts = (holder: PermissionHolder, family: DepositFamily): boolean =>
  canAnywhere(holder, familyInfo(family).accountView);

/** The families whose accounts the holder may read, in the order of the tabs. */
export const accountFamilies = (holder: PermissionHolder): DepositFamily[] =>
  FAMILIES.filter((family) => viewsAccounts(holder, family));

/** A product has no branch, so its codes are checked tenant-wide. */
const productFamilies = (holder: PermissionHolder): DepositFamily[] =>
  FAMILIES.filter((family) => canTenantWide(holder, familyInfo(family).productView));

/** Whether the holder sees the workspace: a read of one of its pages. */
export const holdsDepositsAccess = (holder: PermissionHolder): boolean =>
  accountFamilies(holder).length > 0 || productFamilies(holder).length > 0;

/** Where the workspace opens, for a holder `holdsDepositsAccess` admits. */
export function depositsLanding(holder: PermissionHolder): string {
  const [accounts] = accountFamilies(holder);
  if (accounts !== undefined) return familyInfo(accounts).accountsPath;
  return familyInfo(productFamilies(holder)[0] ?? 'savings').productsPath;
}
