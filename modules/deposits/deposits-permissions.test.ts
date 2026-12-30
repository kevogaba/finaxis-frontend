import { describe, expect, it } from 'vitest';
import { visibleNavigationItems } from '@/components/shell/navigation-items';
import { DEPOSIT_APPROVAL_KINDS } from './approvals/deposit-approval-rules';
import { depositsNavigationItems } from './deposits-navigation';
import { accountFamilies, depositsLanding, holdsDepositsAccess } from './deposits-permissions';

const wide = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });
const atOneBranch = (code: string) => ({
  permissions: [],
  branchPermissions: { [code]: ['branch-1'] },
});
const labels = (holder: Parameters<typeof holdsDepositsAccess>[0]) =>
  visibleNavigationItems(depositsNavigationItems, holder).map(({ label }) => label);

describe('access to Deposits and savings', () => {
  it('opens on the products of the family the holder may read, tenant-wide only', () => {
    expect(depositsLanding(wide('savings_product.view', 'bosa_product.view'))).toBe(
      '/deposits/products',
    );
    expect(depositsLanding(wide('bosa_product.view'))).toBe('/deposits/products/member-deposits');
    expect(labels(wide('bosa_product.view'))).toEqual(['Products']);

    expect(holdsDepositsAccess(atOneBranch('savings_product.view'))).toBe(false);
    expect(labels(atOneBranch('savings_product.view'))).toEqual([]);
  });

  it('shows the unclaimed savings of one branch, and what waits for their approver', () => {
    expect(labels(atOneBranch('savings.view'))).toContain('Unclaimed savings');
    expect(labels(wide('bosa_deposit.view'))).not.toContain('Unclaimed savings');
    expect(labels(wide('savings.view', 'unclaimed_asset.approve'))).toContain('Approvals');
  });

  it('shows the yearly interest and what waits for its approver', () => {
    expect(labels(wide('bosa_deposit.view'))).toContain('Yearly interest');
    expect(labels(atOneBranch('bosa_deposit.view'))).not.toContain('Yearly interest');
    expect(labels(wide('bosa_deposit.view', 'bosa_interest.approve'))).toContain('Approvals');
  });

  it('opens on the accounts first, for a grant at any branch', () => {
    expect(depositsLanding(wide('savings.view', 'savings_product.view'))).toBe(
      '/deposits/accounts',
    );
    expect(labels(atOneBranch('savings.view'))).toEqual([
      'Accounts',
      'Withdrawals',
      'Unclaimed savings',
      'Refunds and offsets',
    ]);
    const reader = atOneBranch('bosa_deposit.view');
    expect(holdsDepositsAccess(reader)).toBe(true);
    expect(accountFamilies(reader)).toEqual(['bosa']);
    expect(depositsLanding(reader)).toBe('/deposits/accounts/member-deposits');
    expect(labels(reader)).toEqual(['Accounts', 'Behind on deposits', 'Refunds and offsets']);
  });

  it('lists the approvals for whoever may decide any of them', () => {
    for (const { code } of Object.values(DEPOSIT_APPROVAL_KINDS)) {
      expect(labels(wide(code))).toContain('Approvals');
    }
    expect(labels(wide('savings.view'))).not.toContain('Approvals');
  });
});
