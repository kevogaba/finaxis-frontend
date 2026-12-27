import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { visibleNavigationItems } from '@/components/shell/navigation-items';
import { paymentsNavigationItems } from './payments-navigation';
import { holdsPaymentsAccess, paymentsLanding } from './payments-permissions';

const ACCOUNTS = 'settlement_account.view';
const TILLS = 'till.view';

const tenantWide = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
});
const pagesOf = (holder: PermissionHolder, held: string[] = []) =>
  visibleNavigationItems(paymentsNavigationItems, holder, held).map(({ href }) => href);

describe('access to Payments', () => {
  it('opens on the tills, then the accounts, for a tenant-wide holder of both views', () => {
    const holder = tenantWide(TILLS, ACCOUNTS);
    expect(holdsPaymentsAccess(holder)).toBe(true);
    expect(pagesOf(holder, [TILLS])).toEqual(['/payments/tills', '/payments/accounts']);
    expect(paymentsLanding(holder)).toBe('/payments/tills');
  });

  it('opens on the accounts for a holder of their view alone', () => {
    const holder = tenantWide(ACCOUNTS);
    expect(holdsPaymentsAccess(holder)).toBe(true);
    expect(pagesOf(holder)).toEqual([paymentsLanding(holder)]);
  });

  it('opens the tills to a holder at one branch: the platform answers those of that branch', () => {
    const holder = { permissions: [], branchPermissions: { [TILLS]: ['branch-1'] } };
    expect(holdsPaymentsAccess(holder)).toBe(true);
    expect(pagesOf(holder, [TILLS])).toEqual([paymentsLanding(holder)]);
  });

  it('is closed to a holder of the accounts at one branch: the platform checks it tenant-wide', () => {
    const holder = { permissions: [], branchPermissions: { [ACCOUNTS]: ['branch-1'] } };
    expect(holdsPaymentsAccess(holder)).toBe(false);
    expect(pagesOf(holder)).toEqual([]);
  });
});
