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
      openingBalances: false,
      appropriations: false,
      chartTemplates: false,
      rates: false,
      tolerances: false,
    });
  });

  it('each flag follows its code', () => {
    expect(accountingApprovalsAccess(wide(['journal.approve', 'journal.view']))).toEqual({
      journals: true,
      accounts: false,
      periods: false,
      openingBalances: false,
      appropriations: false,
      chartTemplates: false,
      rates: false,
      tolerances: false,
    });
    expect(accountingApprovalsAccess(wide(['gl_account.approve', 'gl_account.view']))).toEqual({
      journals: false,
      accounts: true,
      periods: false,
      openingBalances: false,
      appropriations: false,
      chartTemplates: false,
      rates: false,
      tolerances: false,
    });
    expect(accountingApprovalsAccess(wide(['fiscal_period.close', 'fiscal_period.view']))).toEqual({
      journals: false,
      accounts: false,
      periods: true,
      openingBalances: false,
      appropriations: false,
      chartTemplates: false,
      rates: false,
      tolerances: false,
    });
  });
});

describe('opening balances access', () => {
  it('needs the approve code with both of its views', () => {
    const codes = ['opening_balance.approve', 'opening_balance.view', 'journal.view'];
    expect(accountingApprovalsAccess(wide(codes)).openingBalances).toBe(true);
    expect(accountingApprovalsAccess(wide(codes.slice(0, 2))).openingBalances).toBe(false);
  });
});

describe('appropriations access', () => {
  it('needs the approve code with both of its views', () => {
    const codes = ['appropriation.approve', 'appropriation.view', 'journal.view'];
    expect(accountingApprovalsAccess(wide(codes)).appropriations).toBe(true);
    expect(accountingApprovalsAccess(wide(codes.slice(0, 2))).appropriations).toBe(false);
  });
});

describe('tolerances access', () => {
  it('follows exchange_rate_tolerance.approve with the rates view', () => {
    const codes = ['exchange_rate_tolerance.approve', 'exchange_rate.view'];
    expect(accountingApprovalsAccess(wide(codes)).tolerances).toBe(true);
    expect(accountingApprovalsAccess(wide(codes)).rates).toBe(false);
    expect(accountingApprovalsAccess(wide(codes.slice(0, 1))).tolerances).toBe(false);
  });
});

describe('chart templates access', () => {
  it('follows chart_template.approve with its view', () => {
    const codes = ['chart_template.approve', 'gl_account.view'];
    expect(accountingApprovalsAccess(wide(codes)).chartTemplates).toBe(true);
    expect(accountingApprovalsAccess(wide(codes.slice(0, 1))).chartTemplates).toBe(false);
  });
});

describe('rates access', () => {
  it('follows exchange_rate.approve with its view', () => {
    expect(
      accountingApprovalsAccess(wide(['exchange_rate.approve', 'exchange_rate.view'])).rates,
    ).toBe(true);
    expect(accountingApprovalsAccess(wide(['exchange_rate.approve'])).rates).toBe(false);
  });
});

describe('hasAccountingApprovals', () => {
  const NONE = {
    journals: false,
    accounts: false,
    periods: false,
    openingBalances: false,
    appropriations: false,
    chartTemplates: false,
    rates: false,
    tolerances: false,
  };
  it('is false when no flag is set and true when any is', () => {
    expect(hasAccountingApprovals(NONE)).toBe(false);
    for (const flag of [
      'journals',
      'accounts',
      'periods',
      'openingBalances',
      'chartTemplates',
      'rates',
      'tolerances',
    ] as const) {
      expect(hasAccountingApprovals({ ...NONE, [flag]: true })).toBe(true);
    }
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
