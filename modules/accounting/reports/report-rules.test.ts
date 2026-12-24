import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { PostedBranchOption } from '@/modules/accounting/posted-journals/posted-service';
import {
  balanceScope,
  canReadReports,
  reportNotes,
  reportProblem,
  reportScope,
  resolveReportBranch,
} from './report-rules';

const HEAD_OFFICE = '0196c8a2-7d2f-7b1e-8a55-000000000001';
const WESTLANDS = '0196c8a2-7d2f-7b1e-8a55-000000000002';
const NAIROBI = '0196c8a2-7d2f-7b1e-8a55-000000000003';

const VIEW = 'accounting_report.view';

function tenantWide(...codes: string[]): PermissionHolder {
  return { permissions: codes, tenantPermissions: codes, branchPermissions: {} };
}

function branchOnly(branches: Record<string, string[]>): PermissionHolder {
  return {
    permissions: Object.keys(branches),
    tenantPermissions: [],
    branchPermissions: branches,
  };
}

const OPTIONS: readonly PostedBranchOption[] = [
  { value: HEAD_OFFICE, label: 'Head Office' },
  { value: WESTLANDS, label: 'Westlands' },
];

describe('report rules', () => {
  it('reads reports with a branch-only grant; not without the code anywhere', () => {
    expect(canReadReports(branchOnly({ [VIEW]: [HEAD_OFFICE] }))).toBe(true);
    expect(canReadReports(tenantWide(VIEW))).toBe(true);
    expect(canReadReports(tenantWide('journal.view'))).toBe(false);
    expect(canReadReports({ permissions: [] })).toBe(false);
  });

  it('scope lists the BRANCH grant ids', () => {
    expect(reportScope(branchOnly({ [VIEW]: [HEAD_OFFICE, WESTLANDS] }))).toEqual({
      tenantWide: false,
      branchIds: [HEAD_OFFICE, WESTLANDS],
    });
    expect(reportScope(tenantWide(VIEW))).toEqual({ tenantWide: true, branchIds: [] });
  });

  it('a tenant-wide reader keeps a known branch and drops an unknown one with dropped true', () => {
    const scope = reportScope(tenantWide(VIEW));
    expect(resolveReportBranch(WESTLANDS, scope, OPTIONS, null)).toEqual({
      branchId: WESTLANDS,
      dropped: false,
    });
    expect(resolveReportBranch(NAIROBI, scope, OPTIONS, null)).toEqual({
      branchId: null,
      dropped: true,
    });
    expect(resolveReportBranch(null, scope, OPTIONS, HEAD_OFFICE)).toEqual({
      branchId: null,
      dropped: false,
    });
  });

  it('a scoped reader without branch_id resolves to the selected branch, else the first option', () => {
    const scope = reportScope(branchOnly({ [VIEW]: [HEAD_OFFICE, WESTLANDS] }));
    expect(resolveReportBranch(null, scope, OPTIONS, WESTLANDS)).toEqual({
      branchId: WESTLANDS,
      dropped: false,
    });
    expect(resolveReportBranch(null, scope, OPTIONS, NAIROBI)).toEqual({
      branchId: HEAD_OFFICE,
      dropped: false,
    });
    expect(resolveReportBranch(NAIROBI, scope, OPTIONS, null)).toEqual({
      branchId: HEAD_OFFICE,
      dropped: false,
    });
  });

  it('notes: scoped, then branch-only, then dropped', () => {
    const scoped = reportScope(branchOnly({ [VIEW]: [HEAD_OFFICE] }));
    const tenant = reportScope(tenantWide(VIEW));
    expect(
      reportNotes({
        scope: scoped,
        branchId: HEAD_OFFICE,
        branchName: 'Head Office',
        dropped: true,
      }),
    ).toEqual([
      "You can see your branches' figures only. Institution-level postings and other branches aren't included.",
      "Figures for Head Office only. Institution-level postings aren't included.",
      "That branch isn't in your branch list, so every branch is shown.",
    ]);
    expect(
      reportNotes({ scope: tenant, branchId: WESTLANDS, branchName: 'Westlands', dropped: false }),
    ).toEqual(["Figures for Westlands only. Institution-level postings aren't included."]);
    expect(
      reportNotes({ scope: tenant, branchId: null, branchName: null, dropped: false }),
    ).toEqual([]);
  });

  it('reportProblem maps report_range_too_wide to the period sentence in period mode and the window sentence otherwise', () => {
    expect(reportProblem('accounting.report_range_too_wide', { periodScoped: true })).toEqual({
      kind: 'warning',
      message:
        "This fiscal period is longer than 366 days, so it can't be reported as one window. Use dates instead.",
    });
    expect(reportProblem('report_range_too_wide', { periodScoped: false })).toEqual({
      kind: 'warning',
      message: 'A report covers at most 366 days. Narrow the dates.',
    });
  });

  it('maps both unbalanced codes to one sentence, forbidden to kind forbidden, and unknown codes to null', () => {
    const unbalanced = {
      kind: 'warning',
      message:
        "The ledger doesn't balance for this scope, so the report isn't shown. It needs investigating before the figures can be trusted.",
    };
    expect(reportProblem('accounting.trial_balance_unbalanced', { periodScoped: false })).toEqual(
      unbalanced,
    );
    expect(reportProblem('accounting.balance_sheet_unbalanced', { periodScoped: false })).toEqual(
      unbalanced,
    );
    expect(reportProblem('forbidden', { periodScoped: false })).toEqual({
      kind: 'forbidden',
      message: "You can't read reports for this branch.",
    });
    expect(reportProblem('accounting.something_unknown', { periodScoped: false })).toBeNull();
    expect(reportProblem(null, { periodScoped: false })).toBeNull();
  });

  it.each([
    ['classification_pack_missing', /no regulatory pack in force/],
    ['statement_accounts_unclassified', /Some accounts have no line on this statement yet/],
    ['classification_not_applicable', /An equity account is on a cash line/],
    ['statement_language_unavailable', /isn't available in that language/],
    ['cash_flow_unreconciled', /doesn't agree with the ledger/],
    ['changes_in_equity_unreconciled', /doesn't agree with the ledger/],
  ])('says why a classified statement was refused: %s', (code, sentence) => {
    const problem = reportProblem(`accounting.${code}`, { periodScoped: false });
    expect(problem?.kind).toBe('warning');
    expect(problem?.message).toMatch(sentence);
  });

  it('balanceScope: tenant-wide → null branch; scoped at a granted selected branch → that branch; scoped at All branches → null (no card)', () => {
    expect(balanceScope(tenantWide(VIEW), null)).toEqual({ branchId: null });
    expect(balanceScope(tenantWide(VIEW), HEAD_OFFICE)).toEqual({ branchId: null });
    const scoped = branchOnly({ [VIEW]: [HEAD_OFFICE] });
    expect(balanceScope(scoped, HEAD_OFFICE)).toEqual({ branchId: HEAD_OFFICE });
    expect(balanceScope(scoped, null)).toBeNull();
    expect(balanceScope(scoped, WESTLANDS)).toBeNull();
  });
});
