import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';

/** Which approval queues the holder may see (R14). Each is checked tenant-wide, like its action. */
export interface AccountingApprovalsAccess {
  journals: boolean;
  accounts: boolean;
  periods: boolean;
  openingBalances: boolean;
  appropriations: boolean;
  chartTemplates: boolean;
  rates: boolean;
  tolerances: boolean;
}

export function accountingApprovalsAccess(holder: PermissionHolder): AccountingApprovalsAccess {
  return {
    journals: canAllTenantWide(holder, withViews(['journal.approve'])),
    accounts: canAllTenantWide(holder, withViews(['gl_account.approve'])),
    periods: canAllTenantWide(holder, withViews(['fiscal_period.close'])),
    openingBalances: canAllTenantWide(holder, withViews(['opening_balance.approve'])),
    appropriations: canAllTenantWide(holder, withViews(['appropriation.approve'])),
    chartTemplates: canAllTenantWide(holder, withViews(['chart_template.approve'])),
    rates: canAllTenantWide(holder, withViews(['exchange_rate.approve'])),
    tolerances: canAllTenantWide(holder, withViews(['exchange_rate_tolerance.approve'])),
  };
}

export function hasAccountingApprovals(access: AccountingApprovalsAccess): boolean {
  return Object.values(access).some(Boolean);
}

/**
 * The per-row hint on the approvals list (R4): a journal that names a branch other than the
 * session's cannot be approved here, so the row says which branch to select. Journals with no
 * branch, or the selected branch's, get no hint.
 */
export function approvalBranchHint(
  journalBranchId: string | null,
  selectedBranchId: string | null,
  branchName: string,
): string | undefined {
  if (journalBranchId === null || journalBranchId === selectedBranchId) return undefined;
  return `Select ${branchName} to approve.`;
}
