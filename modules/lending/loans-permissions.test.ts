import { describe, expect, it } from 'vitest';
import { visibleNavigationItems } from '@/components/shell/navigation-items';
import { loansNavigationItems } from './loans-navigation';
import { holdsLoansAccess, loansLanding } from './loans-permissions';

const wide = { permissions: ['loan_product.view'], tenantPermissions: ['loan_product.view'] };
const atOneBranch = {
  permissions: [],
  branchPermissions: { 'loan_product.view': ['branch-1'] },
};

describe('access to Loans', () => {
  it('opens on the products for a tenant-wide reader, and not for one branch', () => {
    expect(holdsLoansAccess(wide)).toBe(true);
    expect(loansLanding()).toBe('/loans/products');
    expect(visibleNavigationItems(loansNavigationItems, wide).map(({ label }) => label)).toEqual([
      'Products',
      'Calculator',
    ]);
    expect(holdsLoansAccess(atOneBranch)).toBe(false);
    expect(visibleNavigationItems(loansNavigationItems, atOneBranch)).toEqual([]);
  });
});
