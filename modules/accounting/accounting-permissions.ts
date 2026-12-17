import { canAnywhere, canTenantWide, type PermissionHolder } from '@/auth/permissions';

/** The accounting read codes: a holder of any one of them sees the Accounting workspace. */
export const ACCOUNTING_VIEW_CODES: readonly string[] = [
  'gl_account.view',
  'fiscal_period.view',
  'journal.view',
  'posting_rule.view',
  'reconciliation.view',
  'accounting_report.view',
  'exchange_rate.view',
  'fx_revaluation.view',
];

/** The reads the platform answers target-aware (BG-03): a BRANCH grant at any branch counts. */
export const ACCOUNTING_ANY_BRANCH_CODES: readonly string[] = [
  'journal.view',
  'accounting_report.view',
];

/**
 * Whether the holder holds `code` where the platform checks it. Journal and report codes are
 * target-aware (BG-03): held anywhere, a BRANCH grant at any branch included. Every other
 * accounting code is checked tenant-wide, so a branch-only grant does not count (BG-33).
 */
export function holdsAccountingCode(holder: PermissionHolder, code: string): boolean {
  return code.startsWith('journal.') || code.startsWith('accounting_report.')
    ? canAnywhere(holder, code)
    : canTenantWide(holder, code);
}

/** Whether the holder reads any accounting page that the platform would answer for them. */
export function holdsAccountingAccess(holder: PermissionHolder): boolean {
  return ACCOUNTING_VIEW_CODES.some((code) => holdsAccountingCode(holder, code));
}
