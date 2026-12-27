import { describe, expect, it } from 'vitest';
import { visibleNavigationItems } from '@/components/shell/navigation-items';
import { paymentsNavigationItems } from './payments-navigation';
import { holdsPaymentsAccess, paymentsLanding } from './payments-permissions';

const VIEW = 'settlement_account.view';

describe('access to Payments', () => {
  it('opens on the file layouts for a tenant-wide holder of their view', () => {
    const holder = { permissions: [VIEW], tenantPermissions: [VIEW] };
    expect(holdsPaymentsAccess(holder)).toBe(true);
    const pages = visibleNavigationItems(paymentsNavigationItems, holder);
    expect(pages.map(({ href }) => href)).toEqual([paymentsLanding()]);
  });

  it('is closed to a holder at one branch: the platform checks it tenant-wide', () => {
    const holder = { permissions: [], branchPermissions: { [VIEW]: ['branch-1'] } };
    expect(holdsPaymentsAccess(holder)).toBe(false);
    expect(visibleNavigationItems(paymentsNavigationItems, holder)).toEqual([]);
  });
});
