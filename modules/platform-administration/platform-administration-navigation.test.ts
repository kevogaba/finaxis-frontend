import { describe, expect, it } from 'vitest';
import ManageAccountsOutlined from '@mui/icons-material/ManageAccountsOutlined';
import {
  isNavigationItemActive,
  visibleNavigationItems,
} from '@/components/shell/navigation-items';
import { platformAdministrationNavigationItems } from './platform-administration-navigation';

describe('platformAdministrationNavigationItems', () => {
  it('lists Users after SACCO institutions, gated on user.view', () => {
    expect(platformAdministrationNavigationItems.map((item) => item.href)).toEqual([
      '/platform-admin',
      '/platform-admin/tenants',
      '/platform-admin/users',
      '/platform-admin/audit',
      '/platform-admin/market-holidays',
      '/platform-admin/regulatory-packs',
      '/platform-admin/message-templates',
      '/platform-admin/encryption-keys',
      '/platform-admin/failed-jobs',
    ]);
    expect(platformAdministrationNavigationItems[2]).toMatchObject({
      label: 'Users',
      requiresAny: ['user.view'],
    });
    expect(platformAdministrationNavigationItems[2]?.icon).toBe(ManageAccountsOutlined);
  });

  it('shows Users only to a holder of user.view', () => {
    const labels = (permissions: string[]) =>
      visibleNavigationItems(platformAdministrationNavigationItems, { permissions }).map(
        (item) => item.label,
      );

    expect(labels(['user.view'])).toEqual(['Overview', 'Users']);
    expect(labels(['tenant.view'])).toEqual(['Overview', 'SACCO institutions']);
    expect(labels(['audit.view'])).toEqual(['Overview', 'Audit']);
  });

  it('lists Market holidays after Audit, gated on business_calendar.view, with a label that fits the sidebar', () => {
    expect(platformAdministrationNavigationItems[4]).toMatchObject({
      href: '/platform-admin/market-holidays',
      label: 'Market holidays',
      requiresAny: ['business_calendar.view'],
    });
    const labels = (permissions: string[]) =>
      visibleNavigationItems(platformAdministrationNavigationItems, { permissions }).map(
        (item) => item.label,
      );
    expect(labels(['business_calendar.view'])).toEqual(['Overview', 'Market holidays']);
    expect(labels(['market_holiday.manage'])).toEqual(['Overview']);
  });

  it('lists Regulatory packs before Message templates, gated on regulatory_pack.view, with a label that fits the sidebar', () => {
    expect(platformAdministrationNavigationItems.at(-4)).toMatchObject({
      href: '/platform-admin/regulatory-packs',
      label: 'Regulatory packs',
      requiresAny: ['regulatory_pack.view'],
    });
    const labels = (permissions: string[]) =>
      visibleNavigationItems(platformAdministrationNavigationItems, { permissions }).map(
        (item) => item.label,
      );
    expect(labels(['regulatory_pack.view'])).toEqual(['Overview', 'Regulatory packs']);
    expect(labels(['regulatory_binding.approve'])).toEqual(['Overview']);
  });

  it('lights Users on its own records only, and SACCO institutions on an institution user', () => {
    const INSTITUTION = '17000000-0000-4000-8000-0000000000ac';
    const USER = '17000000-0000-4000-8000-0000000000a7';
    const active = (pathname: string) =>
      platformAdministrationNavigationItems
        .filter((item) => isNavigationItemActive(pathname, item.href))
        .map((item) => item.label);

    expect(active('/platform-admin')).toEqual(['Overview']);
    expect(active('/platform-admin/users')).toEqual(['Users']);
    expect(active(`/platform-admin/users/${USER}`)).toEqual(['Users']);
    expect(active(`/platform-admin/tenants/${INSTITUTION}/users`)).toEqual(['SACCO institutions']);
    expect(active(`/platform-admin/tenants/${INSTITUTION}/users/${USER}`)).toEqual([
      'SACCO institutions',
    ]);
  });

  it('shows Encryption keys only to a holder of the code its one action needs', () => {
    const labels = (permissions: string[]) =>
      visibleNavigationItems(platformAdministrationNavigationItems, { permissions }).map(
        (item) => item.label,
      );
    expect(labels(['tenant_data_key.rotate'])).toEqual(['Overview', 'Encryption keys']);
    expect(labels(['tenant_data_key.view'])).toEqual(['Overview']);
  });

  it('lists Message templates only to a holder of notification_template.view', () => {
    const labels = (permissions: string[]) =>
      visibleNavigationItems(platformAdministrationNavigationItems, { permissions }).map(
        (item) => item.label,
      );
    expect(labels(['notification_template.view'])).toEqual(['Overview', 'Message templates']);
    expect(labels(['notification_default_template.manage'])).toEqual(['Overview']);
  });

  it('lists Failed jobs last, gated on background_job.view', () => {
    expect(platformAdministrationNavigationItems.at(-1)).toMatchObject({
      href: '/platform-admin/failed-jobs',
      label: 'Failed jobs',
      requiresAny: ['background_job.view'],
    });
  });
});
