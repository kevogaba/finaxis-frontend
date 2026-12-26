import { describe, expect, it } from 'vitest';
import { visibleNavigationItems } from '@/components/shell/navigation-items';
import { sharesNavigationItems } from './shares-navigation';
import { holdsSharesAccess, sharesLanding } from './shares-permissions';

const PRODUCTS = 'share_product.view';
const ACCOUNTS = 'share_account.view';
const DIVIDENDS = 'dividend.view';
const wide = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });
const atOneBranch = (code: string) => ({
  permissions: [],
  branchPermissions: { [code]: ['branch-1'] },
});
const labels = (holder: Parameters<typeof holdsSharesAccess>[0]) =>
  visibleNavigationItems(sharesNavigationItems, holder).map(({ label }) => label);

describe('access to Shares', () => {
  it('opens on the accounts, also for a reader of one branch', () => {
    for (const holder of [wide(ACCOUNTS, PRODUCTS), wide(ACCOUNTS), atOneBranch(ACCOUNTS)]) {
      expect(holdsSharesAccess(holder)).toBe(true);
      expect(sharesLanding(holder)).toBe('/shares/accounts');
    }
    expect(labels(wide(ACCOUNTS, DIVIDENDS, PRODUCTS))).toEqual([
      'Accounts',
      'Requests',
      'Behind on shares',
      'Dividends',
      'Products',
    ]);
    expect(labels(atOneBranch(ACCOUNTS))).toEqual(['Accounts', 'Requests', 'Behind on shares']);
  });

  it('opens on the dividends for a tenant-wide holder of their view without the accounts', () => {
    expect(holdsSharesAccess(wide(DIVIDENDS, PRODUCTS))).toBe(true);
    expect(sharesLanding(wide(DIVIDENDS, PRODUCTS))).toBe('/shares/dividends');
    expect(holdsSharesAccess(atOneBranch(DIVIDENDS))).toBe(false);
    expect(labels(atOneBranch(DIVIDENDS))).toEqual([]);
  });

  it('opens on the products for a holder of their view alone, tenant-wide only', () => {
    expect(holdsSharesAccess(wide(PRODUCTS))).toBe(true);
    expect(sharesLanding(wide(PRODUCTS))).toBe('/shares/products');
    expect(labels(wide(PRODUCTS))).toEqual(['Products']);

    expect(holdsSharesAccess(atOneBranch(PRODUCTS))).toBe(false);
    expect(labels(atOneBranch(PRODUCTS))).toEqual([]);
  });
});
