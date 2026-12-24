import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { accountingNavigationItems } from './accounting-navigation';
import {
  ACCOUNTING_ANY_BRANCH_CODES,
  ACCOUNTING_VIEW_CODES,
  holdsAccountingAccess,
  holdsAccountingCode,
} from './accounting-permissions';

describe('holdsAccountingCode journal mutations (R2)', () => {
  it('a BRANCH grant of journal.view counts anywhere', () => {
    const holder: PermissionHolder = {
      permissions: [],
      branchPermissions: { 'journal.view': ['branch-1'] },
    };
    expect(holdsAccountingCode(holder, 'journal.view')).toBe(true);
  });

  it('a BRANCH grant of journal.reverse or journal.approve does not count', () => {
    const holder: PermissionHolder = {
      permissions: [],
      branchPermissions: {
        'journal.reverse': ['branch-1'],
        'journal.approve': ['branch-1'],
      },
    };
    expect(holdsAccountingCode(holder, 'journal.reverse')).toBe(false);
    expect(holdsAccountingCode(holder, 'journal.approve')).toBe(false);
  });

  it('a tenant-wide journal.reverse counts', () => {
    const holder: PermissionHolder = {
      permissions: ['journal.reverse'],
      tenantPermissions: ['journal.reverse'],
    };
    expect(holdsAccountingCode(holder, 'journal.reverse')).toBe(true);
  });
});

describe('ACCOUNTING_VIEW_CODES', () => {
  it('lists the accounting view codes', () => {
    expect([...ACCOUNTING_VIEW_CODES].sort()).toEqual(
      [
        'account_mapping.view',
        'accounting_report.view',
        'appropriation.view',
        'exchange_rate.view',
        'fiscal_period.view',
        'fx_revaluation.view',
        'gl_account.view',
        'journal.view',
        'opening_balance.view',
        'posting_rule.view',
        'reconciliation.view',
      ].sort(),
    );
  });

  it('opens the workspace to every view code that shows a navigation item', () => {
    const shown = accountingNavigationItems
      .flatMap((entry) => entry.requiresAny ?? [])
      .filter((code) => code.endsWith('.view'));
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.filter((code) => !ACCOUNTING_VIEW_CODES.includes(code))).toEqual([]);
  });

  it('marks journal and report reads as the any-branch codes', () => {
    expect([...ACCOUNTING_ANY_BRANCH_CODES].sort()).toEqual(
      ['accounting_report.view', 'journal.view'].sort(),
    );
  });
});

describe('holdsAccountingAccess', () => {
  it('is false for no permissions at all', () => {
    expect(holdsAccountingAccess({ permissions: [] })).toBe(false);
  });

  it('is false for a tenant-only set of non-accounting codes', () => {
    const holder: PermissionHolder = {
      permissions: ['user.view', 'role.view'],
      tenantPermissions: ['user.view', 'role.view'],
    };
    expect(holdsAccountingAccess(holder)).toBe(false);
  });

  it('is true for gl_account.view held tenant-wide', () => {
    const holder: PermissionHolder = {
      permissions: ['gl_account.view'],
      tenantPermissions: ['gl_account.view'],
    };
    expect(holdsAccountingAccess(holder)).toBe(true);
  });

  it('is true for journal.view held only through a branch grant', () => {
    const holder: PermissionHolder = {
      permissions: [],
      tenantPermissions: [],
      branchPermissions: { 'journal.view': ['branch-1'] },
    };
    expect(holdsAccountingAccess(holder)).toBe(true);
  });

  it('is true for a journal code present only in the selected context permissions', () => {
    expect(holdsAccountingAccess({ permissions: ['journal.view'] })).toBe(true);
  });

  it('needs a tenant-wide grant for a tenant-checked code: the platform reads it tenant-wide', () => {
    expect(holdsAccountingAccess({ permissions: ['fx_revaluation.view'] })).toBe(false);
    expect(
      holdsAccountingAccess({
        permissions: ['fx_revaluation.view'],
        tenantPermissions: ['fx_revaluation.view'],
      }),
    ).toBe(true);
  });

  it('ignores a branch grant with an empty branch list', () => {
    const holder: PermissionHolder = {
      permissions: [],
      branchPermissions: { 'journal.view': [] },
    };
    expect(holdsAccountingAccess(holder)).toBe(false);
  });
});

describe('holdsAccountingAccess scope rules', () => {
  const branchOnly = (code: string): PermissionHolder => ({
    permissions: [],
    tenantPermissions: [],
    branchPermissions: { [code]: ['b-1'] },
  });

  it('does not count a branch-only chart read: the chart is read tenant-wide', () => {
    expect(holdsAccountingAccess(branchOnly('gl_account.view'))).toBe(false);
    expect(holdsAccountingAccess(branchOnly('fiscal_period.view'))).toBe(false);
  });

  it('counts a branch-only journal or report read: those reads are target-aware', () => {
    expect(holdsAccountingAccess(branchOnly('journal.view'))).toBe(true);
    expect(holdsAccountingAccess(branchOnly('accounting_report.view'))).toBe(true);
  });

  it('counts a tenant-wide chart read', () => {
    expect(
      holdsAccountingAccess({
        permissions: ['gl_account.view'],
        tenantPermissions: ['gl_account.view'],
      }),
    ).toBe(true);
  });
});
