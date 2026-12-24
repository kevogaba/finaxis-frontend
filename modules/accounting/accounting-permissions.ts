import { canAnywhere, canTenantWide, type PermissionHolder } from '@/auth/permissions';

/** The accounting read codes: a holder of any one of them sees the Accounting workspace. */
export const ACCOUNTING_VIEW_CODES: readonly string[] = [
  'gl_account.view',
  'fiscal_period.view',
  'journal.view',
  'account_mapping.view',
  'posting_rule.view',
  'reconciliation.view',
  'accounting_report.view',
  'exchange_rate.view',
  'fx_revaluation.view',
  'opening_balance.view',
  'appropriation.view',
];

/** The reads the platform answers target-aware (BG-03): a BRANCH grant at any branch counts. */
export const ACCOUNTING_ANY_BRANCH_CODES: readonly string[] = [
  'journal.view',
  'accounting_report.view',
];

/**
 * Whether the holder holds `code` where the platform checks it. The two reads in
 * `ACCOUNTING_ANY_BRANCH_CODES` are target-aware (BG-03): held anywhere, a BRANCH grant at any
 * branch included. Every other accounting code, every journal mutation included, is checked
 * tenant-wide, so a branch-only grant does not count (BG-33, R2).
 */
export function holdsAccountingCode(holder: PermissionHolder, code: string): boolean {
  return ACCOUNTING_ANY_BRANCH_CODES.includes(code)
    ? canAnywhere(holder, code)
    : canTenantWide(holder, code);
}

/** Whether the holder reads any accounting page that the platform would answer for them. */
export function holdsAccountingAccess(holder: PermissionHolder): boolean {
  return ACCOUNTING_VIEW_CODES.some((code) => holdsAccountingCode(holder, code));
}
