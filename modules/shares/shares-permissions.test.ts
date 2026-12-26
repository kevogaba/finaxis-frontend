import { describe, expect, it } from 'vitest';
import { visibleNavigationItems } from '@/components/shell/navigation-items';
import { sharesNavigationItems } from './shares-navigation';
import { holdsSharesAccess } from './shares-permissions';

const VIEW = 'share_product.view';

describe('access to Shares', () => {
  it('opens to a holder of the products’ view, tenant-wide only', () => {
    const wide = { permissions: [VIEW], tenantPermissions: [VIEW] };
    expect(holdsSharesAccess(wide)).toBe(true);
    expect(visibleNavigationItems(sharesNavigationItems, wide).map(({ label }) => label)).toEqual([
      'Products',
    ]);

    const atOneBranch = { permissions: [], branchPermissions: { [VIEW]: ['branch-1'] } };
    expect(holdsSharesAccess(atOneBranch)).toBe(false);
    expect(visibleNavigationItems(sharesNavigationItems, atOneBranch)).toEqual([]);
  });
});
