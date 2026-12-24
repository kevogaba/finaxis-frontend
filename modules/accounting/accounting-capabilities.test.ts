import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { accountingCapabilities } from './accounting-capabilities';

const summary = (holder: PermissionHolder) =>
  accountingCapabilities(holder).map((capability) => [capability.label, capability.detail]);

describe('accountingCapabilities', () => {
  it('gives a preparer, approver and controller all three role groups, in table order', () => {
    const holder: PermissionHolder = {
      permissions: [
        'journal.create_manual',
        'journal.submit',
        'journal.approve',
        'journal.reverse',
      ],
      tenantPermissions: [
        'journal.create_manual',
        'journal.submit',
        'journal.approve',
        'journal.reverse',
      ],
    };
    expect(accountingCapabilities(holder).map((capability) => capability.label)).toEqual([
      'Prepare manual journals',
      'Approve journals',
      'Reverse journals',
    ]);
  });

  it('names preparing and approving opening balances', () => {
    const codes = ['opening_balance.prepare', 'opening_balance.approve'];
    expect(
      summary({ permissions: codes, tenantPermissions: codes }).map(([label]) => label),
    ).toEqual(['Prepare opening balances', 'Approve opening balances']);
  });

  it('names reading, preparing and approving surplus appropriations', () => {
    const codes = ['appropriation.view', 'appropriation.prepare', 'appropriation.approve'];
    expect(
      summary({ permissions: codes, tenantPermissions: codes }).map(([label]) => label),
    ).toEqual([
      'View surplus appropriations',
      'Prepare surplus appropriations',
      'Approve surplus appropriations',
    ]);
  });

  it('names requesting and approving a chart template', () => {
    const codes = ['chart_template.adopt', 'chart_template.approve'];
    expect(
      summary({ permissions: codes, tenantPermissions: codes }).map(([label]) => label),
    ).toEqual(['Request a chart template', 'Approve a chart template']);
  });

  it('gives an approver-only holder only the approval entries', () => {
    const holder: PermissionHolder = {
      permissions: ['gl_account.approve', 'journal.approve'],
      tenantPermissions: ['gl_account.approve', 'journal.approve'],
    };
    expect(summary(holder)).toEqual([
      ['Approve chart changes', 'organisation-wide'],
      ['Approve journals', 'organisation-wide'],
    ]);
  });

  it('describes a branch-only journal.view as readable at some branches only', () => {
    const holder: PermissionHolder = {
      permissions: [],
      tenantPermissions: [],
      branchPermissions: { 'journal.view': ['branch-1'] },
    };
    expect(summary(holder)).toEqual([['Read posted journals', 'at some branches only']]);
  });

  it('gives no entries to a holder with no accounting codes', () => {
    expect(accountingCapabilities({ permissions: ['user.view'] })).toEqual([]);
  });

  it('lists the chart view, fiscal calendar and report entries once each for a full holder', () => {
    const codes = [
      'gl_account.view',
      'gl_account.create',
      'gl_account.update',
      'gl_account.submit',
      'gl_account.approve',
      'fiscal_period.open',
      'fiscal_period.close',
      'fiscal_period.reopen',
      'fiscal_period.lock',
      'journal.view',
      'accounting_report.view',
    ];
    const holder: PermissionHolder = { permissions: codes, tenantPermissions: codes };
    expect(accountingCapabilities(holder).map((capability) => capability.label)).toEqual([
      'View the chart of accounts',
      'Maintain the chart',
      'Approve chart changes',
      'Run the fiscal calendar',
      'Read posted journals',
      'Read reports',
    ]);
  });
});

describe('exchange rate capabilities', () => {
  it('lists viewing, proposing and approving rates apart', () => {
    const codes = ['exchange_rate.view', 'exchange_rate.propose', 'exchange_rate.approve'];
    expect(summary({ permissions: codes, tenantPermissions: codes })).toEqual([
      ['View exchange rates', 'organisation-wide'],
      ['Propose exchange rates', 'organisation-wide'],
      ['Approve exchange rates', 'organisation-wide'],
    ]);
  });

  it('lists the two tolerance capabilities apart', () => {
    const codes = [
      'exchange_rate.view',
      'exchange_rate_tolerance.propose',
      'exchange_rate_tolerance.approve',
    ];
    expect(summary({ permissions: codes, tenantPermissions: codes })).toEqual([
      ['View exchange rates', 'organisation-wide'],
      ['Propose exchange rate tolerances', 'organisation-wide'],
      ['Approve and retire exchange rate tolerances', 'organisation-wide'],
    ]);
  });
});

describe('accountingCapabilities scope rules', () => {
  it('gives no Approve journals entry to a branch-only journal.approve grant (R2)', () => {
    const holder = {
      permissions: [],
      tenantPermissions: [],
      branchPermissions: { 'journal.approve': ['b-1'] },
    };
    expect(accountingCapabilities(holder).map((capability) => capability.label)).not.toContain(
      'Approve journals',
    );
  });

  it('lists no chart capability for a branch-only chart read', () => {
    const holder = {
      permissions: [],
      tenantPermissions: [],
      branchPermissions: { 'gl_account.view': ['b-1'] },
    };
    expect(accountingCapabilities(holder)).toEqual([]);
  });
});
