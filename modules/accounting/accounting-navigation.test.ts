import { describe, expect, it } from 'vitest';
import { visibleNavigationItems } from '@/components/shell/workspace-navigation';
import { permissionScopes } from '@/test/permission-scopes';
import { permissionHolder } from '@/auth/permissions';
import { accountingNavigationItems } from './accounting-navigation';

function holder(codes: string[], branchOnly: string[] = []) {
  return permissionHolder({
    permissions: codes,
    permission_scopes: permissionScopes(codes, branchOnly),
  });
}

describe('accountingNavigationItems', () => {
  it('holds Overview, then the chart of accounts', () => {
    expect(accountingNavigationItems.map((item) => item.label).slice(0, 2)).toEqual([
      'Overview',
      'Chart of accounts',
    ]);
    const [overview] = accountingNavigationItems;
    expect(overview?.href).toBe('/accounting');
    expect(overview?.requiresAny).toBeUndefined();
  });

  it('gates the chart on gl_account.view, checked tenant-wide', () => {
    const chart = accountingNavigationItems.find((item) => item.href === '/accounting/accounts');
    expect(chart).toMatchObject({
      label: 'Chart of accounts',
      requiresAny: ['gl_account.view'],
      tenantWide: true,
    });
  });

  it('places Fiscal calendar after Chart of accounts, requiring fiscal_period.view tenant-wide', () => {
    expect(accountingNavigationItems.map((item) => item.label)).toEqual([
      'Overview',
      'Chart of accounts',
      'Fiscal calendar',
    ]);
    const fiscal = accountingNavigationItems.find((item) => item.href === '/accounting/fiscal');
    expect(fiscal).toMatchObject({
      label: 'Fiscal calendar',
      requiresAny: ['fiscal_period.view'],
      tenantWide: true,
    });
  });

  it('keeps every item href under /accounting', () => {
    for (const item of accountingNavigationItems) {
      expect(item.href.startsWith('/accounting')).toBe(true);
    }
  });

  it('shows Overview to a holder with no accounting permission', () => {
    expect(
      visibleNavigationItems(accountingNavigationItems, { permissions: [] }).map(
        (item) => item.label,
      ),
    ).toEqual(['Overview']);
  });

  it('shows the chart to a tenant-wide gl_account.view holder', () => {
    expect(
      visibleNavigationItems(accountingNavigationItems, holder(['gl_account.view'])).map(
        (item) => item.label,
      ),
    ).toEqual(['Overview', 'Chart of accounts']);
  });

  it('shows the fiscal calendar to a tenant-wide fiscal_period.view holder', () => {
    expect(
      visibleNavigationItems(accountingNavigationItems, holder(['fiscal_period.view'])).map(
        (item) => item.label,
      ),
    ).toEqual(['Overview', 'Fiscal calendar']);
  });

  it('hides the chart from a branch-only gl_account.view holder (BG-33)', () => {
    expect(
      visibleNavigationItems(
        accountingNavigationItems,
        holder(['gl_account.view'], ['gl_account.view']),
      ).map((item) => item.label),
    ).toEqual(['Overview']);
  });
});
