import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { visibleNavigationItems } from '@/components/shell/navigation-items';
import { paymentsNavigationItems } from './payments-navigation';
import { holdsPaymentsAccess, paymentsLanding } from './payments-permissions';

const ACCOUNTS = 'settlement_account.view';
const TILLS = 'till.view';
const OPERATE = 'till_session.operate';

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

  it("opens on a teller's own till, and on every till for who also looks after them", () => {
    const teller = tenantWide(TILLS, OPERATE);
    expect(paymentsLanding(teller)).toBe('/payments/till');
    expect(pagesOf(teller, [TILLS, OPERATE])).toEqual(['/payments/till', '/payments/tills']);
    expect(paymentsLanding(tenantWide(TILLS, OPERATE, 'till_session.supervise'))).toBe(
      '/payments/tills',
    );
  });

  it('is closed to a holder of the accounts at one branch: the platform checks it tenant-wide', () => {
    const holder = { permissions: [], branchPermissions: { [ACCOUNTS]: ['branch-1'] } };
    expect(holdsPaymentsAccess(holder)).toBe(false);
    expect(pagesOf(holder)).toEqual([]);
  });

  it('opens on the receipts for somebody who only reads those', () => {
    const holder = tenantWide('receipt.view');
    expect(paymentsLanding(holder)).toBe('/payments/receipts');
    expect(pagesOf(holder, ['receipt.view'])).toEqual(['/payments/receipts']);
  });

  it('opens on where members are paid for a tenant-wide reader of payouts alone', () => {
    const holder = tenantWide('payout.view');
    expect(holdsPaymentsAccess(holder)).toBe(true);
    expect(paymentsLanding(holder)).toBe('/payments/payout-accounts');
    expect(pagesOf(holder, ['payout.view'])).toEqual(['/payments/payout-accounts']);
    const atBranch = { permissions: [], branchPermissions: { 'payout.view': ['branch-1'] } };
    expect(holdsPaymentsAccess(atBranch)).toBe(false);
  });
});
