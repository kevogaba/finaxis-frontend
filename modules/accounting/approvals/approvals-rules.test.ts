import { describe, expect, it } from 'vitest';
import {
  accountingApprovalsAccess,
  approvalBranchHint,
  hasAccountingApprovals,
} from './approvals-rules';

/** Every code held tenant-wide (with its views, which `withViews` adds where needed). */
const wide = (permissions: readonly string[]) => ({ permissions, tenantPermissions: permissions });

describe('accountingApprovalsAccess', () => {
  it('journal.approve without journal.view gives no journals section', () => {
    const access = accountingApprovalsAccess(wide(['journal.approve']));
    expect(access.journals).toBe(false);
  });

  it('a branch-only grant counts for nothing', () => {
    const holder = {
      permissions: ['journal.approve', 'journal.view', 'gl_account.approve', 'gl_account.view'],
      tenantPermissions: [],
      branchPermissions: { 'journal.approve': ['b-1'], 'gl_account.approve': ['b-1'] },
    };
    expect(accountingApprovalsAccess(holder)).toEqual({
      journals: false,
      accounts: false,
      periods: false,
    });
  });

  it('each flag follows its code', () => {
    expect(accountingApprovalsAccess(wide(['journal.approve', 'journal.view']))).toEqual({
      journals: true,
      accounts: false,
      periods: false,
    });
    expect(accountingApprovalsAccess(wide(['gl_account.approve', 'gl_account.view']))).toEqual({
      journals: false,
      accounts: true,
      periods: false,
    });
    expect(accountingApprovalsAccess(wide(['fiscal_period.close', 'fiscal_period.view']))).toEqual({
      journals: false,
      accounts: false,
      periods: true,
    });
  });
});

describe('hasAccountingApprovals', () => {
  it('is false when no flag is set and true when any is', () => {
    expect(hasAccountingApprovals({ journals: false, accounts: false, periods: false })).toBe(
      false,
    );
    expect(hasAccountingApprovals({ journals: false, accounts: false, periods: true })).toBe(true);
    expect(hasAccountingApprovals({ journals: true, accounts: false, periods: false })).toBe(true);
  });
});

describe('approvalBranchHint', () => {
  const HEAD_OFFICE = 'b-head';
  const NORTH = 'b-north';

  it('names the journal branch when the session is elsewhere', () => {
    expect(approvalBranchHint(HEAD_OFFICE, null, 'Head Office')).toBe(
      'Select Head Office to approve.',
    );
    expect(approvalBranchHint(HEAD_OFFICE, NORTH, 'Head Office')).toBe(
      'Select Head Office to approve.',
    );
  });

  it('gives no hint on a row of the selected branch, or a tenant-level journal', () => {
    expect(approvalBranchHint(HEAD_OFFICE, HEAD_OFFICE, 'Head Office')).toBeUndefined();
    expect(approvalBranchHint(null, NORTH, 'Head Office')).toBeUndefined();
  });
});
