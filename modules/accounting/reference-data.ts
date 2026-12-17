import type { StatusTone } from '@/components/data-display/status-chip';

/**
 * Chart-of-accounts reference values (contract B.4, AG-5: no route lists them). Each table mirrors
 * its backend enum in the order the contract gives; `reference-data.test.ts` pins them. A value the
 * backend adds later reads as `Unknown (VALUE)`, never as an error.
 */

export interface ReferenceEntry {
  readonly value: string;
  readonly label: string;
}

export type ReferenceTable = readonly ReferenceEntry[];

/** `AccountClass`, `domain/GlAccountModel.kt`. */
export const ACCOUNT_CLASSES: ReferenceTable = [
  { value: 'ASSET', label: 'Asset' },
  { value: 'LIABILITY', label: 'Liability' },
  { value: 'EQUITY', label: 'Equity' },
  { value: 'INCOME', label: 'Income' },
  { value: 'EXPENSE', label: 'Expense' },
];

/** `AccountUsage`, `domain/GlAccountModel.kt`. */
export const ACCOUNT_USAGES: ReferenceTable = [
  { value: 'HEADER', label: 'Header' },
  { value: 'POSTABLE', label: 'Postable' },
];

/** `NormalBalance`, `domain/GlAccountModel.kt`: derived from the class and the contra flag. */
export const NORMAL_BALANCES: ReferenceTable = [
  { value: 'DEBIT', label: 'Debit' },
  { value: 'CREDIT', label: 'Credit' },
];

/** `GlAccountStatus`, `domain/GlAccountModel.kt`. */
export const GL_ACCOUNT_STATUSES: ReferenceTable = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PENDING_APPROVAL', label: 'Pending approval' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

/** `GlAccountDesignation`, `domain/GlAccountModel.kt`. */
export const DESIGNATIONS: ReferenceTable = [
  { value: 'FX_ROUNDING', label: 'FX rounding' },
  { value: 'FX_REVALUATION', label: 'FX revaluation' },
];

/** `ControlSubledgerKind`, `SubledgerProofProvider.kt`. */
export const CONTROL_SUBLEDGER_KINDS: ReferenceTable = [
  { value: 'SAVINGS_DEPOSITS', label: 'Savings deposits' },
  { value: 'SHARE_CAPITAL', label: 'Share capital' },
  { value: 'LOAN_PRINCIPAL', label: 'Loan principal' },
  { value: 'ACCRUED_INTEREST_RECEIVABLE', label: 'Accrued interest receivable' },
  { value: 'ACCRUED_INTEREST_PAYABLE', label: 'Accrued interest payable' },
  { value: 'TELLER_CASH', label: 'Teller cash' },
  { value: 'SUSPENSE', label: 'Suspense' },
];

/** The label for a value in its table, or `Unknown (VALUE)` for one the table does not hold. */
export function labelFor(table: ReferenceTable, value: string): string {
  return table.find((entry) => entry.value === value)?.label ?? `Unknown (${value})`;
}

const GL_STATUS_TONES: Readonly<Record<string, StatusTone>> = {
  ACTIVE: 'success',
  DRAFT: 'warning',
  PENDING_APPROVAL: 'warning',
  INACTIVE: 'default',
  CANCELLED: 'default',
};

/** The chip tone of a GL account status; an unknown status is neutral. */
export function statusTone(status: string): StatusTone {
  return GL_STATUS_TONES[status] ?? 'default';
}
