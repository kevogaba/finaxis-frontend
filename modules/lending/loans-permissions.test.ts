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
  it('opens on the applications, also for somebody who reads those of one branch', () => {
    const reader = { permissions: [], branchPermissions: { 'loan.view': ['branch-1'] } };
    expect(holdsLoansAccess(reader)).toBe(true);
    expect(loansLanding(reader)).toBe('/loans/applications');
    expect(loansLanding({ ...wide, ...reader })).toBe('/loans/applications');
    expect(
      visibleNavigationItems(loansNavigationItems, { permissions: ['loan.view'] }).map(
        ({ label }) => label,
      ),
    ).toEqual(['Applications', 'Loans', 'Late loans']);
  });

  it('shows what one branch may read, whichever branch is selected', () => {
    const reader = { permissions: [], branchPermissions: { 'loan.view': ['branch-1'] } };
    const expected = ['Applications', 'Loans', 'Late loans'];
    expect(visibleNavigationItems(loansNavigationItems, reader).map(({ label }) => label)).toEqual(
      expected,
    );
    // The browser's holder has no branch grants; the server says which codes are held at one.
    expect(
      visibleNavigationItems(loansNavigationItems, { permissions: [] }, ['loan.view']).map(
        ({ label }) => label,
      ),
    ).toEqual(expected);
  });

  it('opens on the products for a tenant-wide reader, and not for one branch', () => {
    expect(holdsLoansAccess(wide)).toBe(true);
    expect(loansLanding(wide)).toBe('/loans/products');
    expect(visibleNavigationItems(loansNavigationItems, wide).map(({ label }) => label)).toEqual([
      'Products',
      'Calculator',
    ]);
    expect(holdsLoansAccess(atOneBranch)).toBe(false);
    expect(visibleNavigationItems(loansNavigationItems, atOneBranch)).toEqual([]);
  });

  it('opens on the approval rules for somebody who reads only those', () => {
    const rules = { permissions: ['loan_policy.view'], tenantPermissions: ['loan_policy.view'] };
    expect(holdsLoansAccess(rules)).toBe(true);
    expect(loansLanding(rules)).toBe('/loans/approval-rules');
    expect(visibleNavigationItems(loansNavigationItems, rules).map(({ label }) => label)).toEqual([
      'Approval rules',
    ]);
  });

  it.each([
    ['loan_insider.view', '/loans/insiders'],
    ['core_capital.view', '/loans/core-capital'],
  ])('opens on the page that %s reads', (code, path) => {
    const reader = { permissions: [code], tenantPermissions: [code] };
    expect(holdsLoansAccess(reader)).toBe(true);
    expect(loansLanding(reader)).toBe(path);
    expect(visibleNavigationItems(loansNavigationItems, reader).map(({ label }) => label)).toEqual([
      'Insiders and capital',
    ]);
  });
});
