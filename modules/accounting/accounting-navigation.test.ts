import { describe, expect, it } from 'vitest';
import { visibleNavigationItems } from '@/components/shell/navigation-items';
import { permissionScopes } from '@/test/permission-scopes';
import { permissionHolder } from '@/auth/permissions';
import { APPROVAL_KINDS } from './approvals/approvals-rules';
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
    expect(accountingNavigationItems.map((item) => item.label).slice(0, 3)).toEqual([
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

  it('places the other pages after Fiscal calendar, in that order', () => {
    expect(accountingNavigationItems.map((item) => item.label)).toEqual([
      'Overview',
      'Chart of accounts',
      'Fiscal calendar',
      'Opening balances',
      'Appropriations',
      'Account mapping',
      'Posting rules',
      'Manual journals',
      'Posted journals',
      'Reports',
      'Exchange rates',
      'FX revaluations',
      'Approvals',
    ]);
    expect(
      accountingNavigationItems.find((item) => item.href === '/accounting/opening-balances'),
    ).toMatchObject({ requiresAny: ['opening_balance.view'], tenantWide: true });
    expect(
      accountingNavigationItems.find((item) => item.href === '/accounting/appropriations'),
    ).toMatchObject({ requiresAny: ['appropriation.view'], tenantWide: true });
    expect(
      accountingNavigationItems.find((item) => item.href === '/accounting/mapping-sets'),
    ).toMatchObject({ requiresAny: ['account_mapping.view'], tenantWide: true });
    const journals = accountingNavigationItems.find(
      (item) => item.href === '/accounting/manual-journals',
    );
    expect(journals).toMatchObject({
      label: 'Manual journals',
      requiresAny: ['journal.view'],
      tenantWide: true,
    });
    const approvals = accountingNavigationItems.find(
      (item) => item.href === '/accounting/approvals',
    );
    expect(approvals).toMatchObject({ label: 'Approvals', tenantWide: true });
  });

  it.each(Object.values(APPROVAL_KINDS).map(({ code }) => code))(
    'shows Approvals to whoever may only decide on %s',
    (code) => {
      expect(
        visibleNavigationItems(accountingNavigationItems, holder([code])).map((item) => item.label),
      ).toEqual(['Overview', 'Approvals']);
    },
  );

  it('gates Exchange rates on exchange_rate.view, checked tenant-wide', () => {
    const labels = (branchOnly: string[]) =>
      visibleNavigationItems(
        accountingNavigationItems,
        holder(['exchange_rate.view'], branchOnly),
      ).map((item) => item.label);
    expect(labels([])).toEqual(['Overview', 'Exchange rates']);
    expect(labels(['exchange_rate.view'])).toEqual(['Overview']);
  });

  it('gates Posted journals on journal.view, checked at any branch, and places it after Manual journals', () => {
    const posted = accountingNavigationItems.find((item) => item.href === '/accounting/journals');
    expect(posted).toMatchObject({
      label: 'Posted journals',
      requiresAny: ['journal.view'],
      anyBranch: true,
    });
    expect(posted?.tenantWide).toBeUndefined();
  });

  it('shows Posted journals to a branch-only journal.view holder', () => {
    expect(
      visibleNavigationItems(
        accountingNavigationItems,
        holder(['journal.view'], ['journal.view']),
      ).map((item) => item.label),
    ).toEqual(['Overview', 'Posted journals']);
  });

  it('hides Posted journals from a holder without journal.view', () => {
    expect(
      visibleNavigationItems(accountingNavigationItems, holder(['gl_account.view'])).map(
        (item) => item.label,
      ),
    ).not.toContain('Posted journals');
  });

  it('hides Manual journals and Approvals from a branch-only journal.view and journal.approve holder', () => {
    const branchOnly = holder(
      ['journal.view', 'journal.approve'],
      ['journal.view', 'journal.approve'],
    );
    expect(
      visibleNavigationItems(accountingNavigationItems, branchOnly).map((item) => item.label),
    ).toEqual(['Overview', 'Posted journals']);
  });

  it('shows Manual journals to a tenant-wide journal.view holder', () => {
    expect(
      visibleNavigationItems(accountingNavigationItems, holder(['journal.view'])).map(
        (item) => item.label,
      ),
    ).toEqual(['Overview', 'Manual journals', 'Posted journals']);
  });

  it('places Reports after Posted journals, gated on accounting_report.view checked at any branch', () => {
    const index = accountingNavigationItems.findIndex(
      (item) => item.href === '/accounting/journals',
    );
    expect(accountingNavigationItems[index + 1]).toMatchObject({
      href: '/accounting/reports',
      label: 'Reports',
      requiresAny: ['accounting_report.view'],
      anyBranch: true,
    });
    expect(accountingNavigationItems[index + 1]?.tenantWide).toBeUndefined();
  });

  it('shows Reports to a branch-only accounting_report.view holder', () => {
    expect(
      visibleNavigationItems(
        accountingNavigationItems,
        holder(['accounting_report.view'], ['accounting_report.view']),
      ).map((item) => item.label),
    ).toEqual(['Overview', 'Reports']);
  });

  it('hides Reports from a holder without accounting_report.view', () => {
    expect(
      visibleNavigationItems(accountingNavigationItems, holder(['journal.view'])).map(
        (item) => item.label,
      ),
    ).not.toContain('Reports');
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
