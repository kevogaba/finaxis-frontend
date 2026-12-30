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

/** `value` when the table has it, else `null`: a filter in a URL the platform would refuse is dropped. */
export const knownValue = (table: ReferenceTable, value: string | null): string | null =>
  table.some((entry) => entry.value === value) ? value : null;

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

/** The statuses the chart lists: a cancelled draft is in no list. */
export const CHART_STATUSES: ReferenceTable = GL_ACCOUNT_STATUSES.filter(
  ({ value }) => value !== 'CANCELLED',
);

/** `GlAccountDesignation`, `domain/GlAccountModel.kt`. */
export const DESIGNATIONS: ReferenceTable = [
  { value: 'FX_ROUNDING', label: 'FX rounding' },
  { value: 'FX_REVALUATION', label: 'FX revaluation' },
  { value: 'FX_REALISED', label: 'Realised FX gain or loss' },
  { value: 'RETAINED_EARNINGS', label: 'Retained earnings' },
  { value: 'STATUTORY_RESERVE', label: 'Statutory reserve' },
  { value: 'INTER_BRANCH', label: 'Inter-branch' },
  { value: 'RECEIPTS_CLEARING', label: 'Receipts clearing' },
  { value: 'PAYOUTS_CLEARING', label: 'Payouts clearing' },
  { value: 'CASH_OVER_SHORT', label: 'Cash over and short' },
];

/**
 * What an account needs before the platform lets it hold each designation (`chk_gl_account_designation_*`
 * and `ChartOfAccountsService`), keyed by designation; `''` is no choice yet.
 */
export const DESIGNATION_HELP: Readonly<Record<string, string>> = {
  '': 'Optional. Only one account can hold each designation.',
  FX_ROUNDING:
    'Needs a postable income or expense account in the organisation currency, with manual posting on and not a control account.',
  FX_REVALUATION:
    'Needs a postable income or expense account in the organisation currency, with manual posting off and not a control account.',
  FX_REALISED:
    'Needs a postable income or expense account in the organisation currency, with manual posting off and not a control account.',
  RETAINED_EARNINGS:
    'Needs a postable equity account in the organisation currency that is not a contra or control account. The year-end close moves profit or loss here.',
  STATUTORY_RESERVE:
    'Needs a postable equity account in the organisation currency, with manual posting off, that is not a contra or control account. A surplus appropriation transfers to it.',
  INTER_BRANCH:
    'Needs a postable asset or liability account in the organisation currency, with manual posting off, and not monetary, contra or control.',
  RECEIPTS_CLEARING:
    'Needs a postable asset or liability account in the organisation currency, watched as Clearing, with manual posting off, and not a contra or control account. Money received waits here until it pays something.',
  PAYOUTS_CLEARING:
    'Needs a postable asset or liability account in the organisation currency, watched as Clearing, with manual posting off, and not a contra or control account. Money owed to members waits here until it is paid out.',
  CASH_OVER_SHORT:
    'Needs a postable income or expense account in the organisation currency, with manual posting off, and not a contra or control account. Differences counted in a till go here.',
};

/** `BalanceWatchKind`: what a holding account is for, so its balance is watched against a threshold. */
export const BALANCE_WATCH_KINDS: ReferenceTable = [
  { value: 'SUSPENSE', label: 'Suspense' },
  { value: 'CLEARING', label: 'Clearing' },
];

/** `ClassificationScheme`, `ReportingLineModel.kt`: how statements and returns group accounts. */
export const CLASSIFICATION_SCHEMES: ReferenceTable = [
  { value: 'CASH_FLOW', label: 'Cash flow statement' },
  { value: 'EQUITY_COMPONENT', label: 'Statement of changes in equity' },
  { value: 'RETURN_LINE', label: 'Regulatory return' },
];

/** `CashFlowSection`, the part of the cash flow statement a line belongs to. */
export const CASH_FLOW_SECTIONS: ReferenceTable = [
  { value: 'CASH', label: 'Cash and cash equivalents' },
  { value: 'OPERATING', label: 'Operating activities' },
  { value: 'INVESTING', label: 'Investing activities' },
  { value: 'FINANCING', label: 'Financing activities' },
];

/** `ControlSubledgerKind`, `SubledgerProofProvider.kt`. */
export const CONTROL_SUBLEDGER_KINDS: ReferenceTable = [
  { value: 'SAVINGS_DEPOSITS', label: 'Savings (FOSA)' },
  { value: 'MEMBER_DEPOSITS', label: 'Member deposits (BOSA)' },
  { value: 'SHARE_CAPITAL', label: 'Share capital' },
  { value: 'LOAN_PRINCIPAL', label: 'Loan principal' },
  { value: 'ACCRUED_INTEREST_RECEIVABLE', label: 'Accrued interest receivable' },
  { value: 'ACCRUED_INTEREST_PAYABLE', label: 'Accrued interest payable' },
  { value: 'TELLER_CASH', label: 'Teller cash' },
  { value: 'SUSPENSE', label: 'Suspense' },
];

/** `ManualJournalStatus`, `domain/ManualJournalModel.kt` (contract D.5). */
export const MANUAL_JOURNAL_STATUSES: ReferenceTable = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PENDING_APPROVAL', label: 'Pending approval' },
  { value: 'POSTED', label: 'Posted' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

/** `OpeningBatchStatus`, `domain/OpeningBalanceModel.kt` (completion contract, section 4). */
export const OPENING_BATCH_STATUSES: ReferenceTable = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PENDING_APPROVAL', label: 'Pending approval' },
  { value: 'POSTED', label: 'Posted' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'REVERSED', label: 'Reversed' },
];

/** `AppropriationStatus`, `domain/SurplusAppropriationModel.kt`: the opening batch's five. */
export const APPROPRIATION_STATUSES: ReferenceTable = OPENING_BATCH_STATUSES;

/** `SurplusSource`: where the year's surplus was read from. */
export const SURPLUS_SOURCES: ReferenceTable = [
  { value: 'LEDGER', label: 'From the ledger' },
  { value: 'DECLARED', label: 'Declared' },
];

/** `AppropriationLineKind`. */
export const APPROPRIATION_LINE_KINDS: ReferenceTable = [
  { value: 'STATUTORY_RESERVE', label: 'Statutory reserve' },
  { value: 'RESERVE_TRANSFER', label: 'Other reserve' },
  { value: 'DIVIDEND', label: "Members' dividend" },
  { value: 'DEPOSIT_INTEREST', label: 'Yearly interest on member deposits' },
];

/** `StatementSection`, `application/reporting/FinancialStatementModels.kt` (contract F.3). */
export const STATEMENT_SECTIONS: ReferenceTable = [
  { value: 'ASSETS', label: 'Assets' },
  { value: 'LIABILITIES', label: 'Liabilities' },
  { value: 'EQUITY', label: 'Equity' },
  { value: 'INCOME', label: 'Income' },
  { value: 'EXPENSES', label: 'Expenses' },
];

/** `PostingSide`, `domain/AccountingDomain.kt` (contract D.5). */
export const POSTING_SIDES: ReferenceTable = [
  { value: 'DEBIT', label: 'Debit' },
  { value: 'CREDIT', label: 'Credit' },
];

/** `JournalEntryType`, `domain/LedgerModel.kt` (contract E.4). */
export const JOURNAL_ENTRY_TYPES: ReferenceTable = [
  { value: 'STANDARD', label: 'Standard' },
  { value: 'MANUAL', label: 'Manual' },
  { value: 'REVERSAL', label: 'Reversal' },
  { value: 'REVALUATION', label: 'FX revaluation' },
  { value: 'CLOSING', label: 'Year-end closing' },
  { value: 'OPENING', label: 'Opening balances' },
  { value: 'APPROPRIATION', label: 'Surplus appropriation' },
  { value: 'ACCRUAL', label: 'Accrued interest' },
];

/** `PostingRequestStatus`, `domain/LedgerModel.kt` (contract E.4). */
export const POSTING_REQUEST_STATUSES: ReferenceTable = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'POSTED', label: 'Posted' },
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

/** `FiscalPeriodStatus`, `domain/FiscalPeriodStates.kt` (contract C.4). */
export const FISCAL_PERIOD_STATUSES: ReferenceTable = [
  { value: 'FUTURE', label: 'Future' },
  { value: 'OPEN', label: 'Open' },
  { value: 'CLOSED', label: 'Closed' },
  { value: 'LOCKED', label: 'Locked' },
];

/** `FiscalPeriodCloseRequestStatus`, `application/FiscalPeriodCloseRequestPorts.kt` (contract C.4). */
export const CLOSE_REQUEST_STATUSES: ReferenceTable = [
  { value: 'PENDING', label: 'Pending approval' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'WITHDRAWN', label: 'Withdrawn' },
];

/** `FiscalYearLayoutKind`, `adapter/inbound/web/dto/FiscalCalendarApiDtos.kt` (contract C.4). */
export const FISCAL_YEAR_LAYOUT_KINDS: ReferenceTable = [
  { value: 'CALENDAR_MONTHS', label: 'Calendar months' },
  { value: 'WEEK_PATTERN', label: 'Week pattern (4-4-5 or 13 × 4 weeks)' },
  { value: 'EXPLICIT', label: 'Periods I set out' },
  { value: 'UNDIVIDED', label: 'No periods yet (add them one by one)' },
];

/** `WeekPatternKind`, `domain/FiscalCalendarPlanner.kt` (contract C.4). */
export const WEEK_PATTERNS: ReferenceTable = [
  { value: 'FOUR_FOUR_FIVE', label: '4-4-5 weeks' },
  { value: 'THIRTEEN_FOUR_WEEK', label: '13 periods of 4 weeks' },
];

const PERIOD_STATUS_TONES: Readonly<Record<string, StatusTone>> = {
  FUTURE: 'info',
  OPEN: 'success',
  CLOSED: 'warning',
  LOCKED: 'default',
};

/** The chip tone of a fiscal period status; an unknown status is neutral. */
export function periodStatusTone(status: string): StatusTone {
  return PERIOD_STATUS_TONES[status] ?? 'default';
}

const CLOSE_REQUEST_TONES: Readonly<Record<string, StatusTone>> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'error',
  WITHDRAWN: 'default',
};

/** The chip tone of a close request status; an unknown status is neutral. */
export function closeRequestTone(status: string): StatusTone {
  return CLOSE_REQUEST_TONES[status] ?? 'default';
}

const MANUAL_JOURNAL_TONES: Readonly<Record<string, StatusTone>> = {
  DRAFT: 'info',
  PENDING_APPROVAL: 'warning',
  POSTED: 'success',
  CANCELLED: 'default',
};

/** The chip tone of a manual journal status; an unknown status is neutral. */
export function manualJournalTone(status: string): StatusTone {
  return MANUAL_JOURNAL_TONES[status] ?? 'default';
}

const OPENING_BATCH_TONES: Readonly<Record<string, StatusTone>> = {
  DRAFT: 'info',
  PENDING_APPROVAL: 'warning',
  POSTED: 'success',
  CANCELLED: 'default',
  REVERSED: 'warning',
};

/** The chip tone of an opening-balance batch status; an unknown status is neutral. */
export function openingBatchTone(status: string): StatusTone {
  return OPENING_BATCH_TONES[status] ?? 'default';
}

const JOURNAL_ENTRY_TYPE_TONES: Readonly<Record<string, StatusTone>> = {
  MANUAL: 'info',
  REVERSAL: 'warning',
};

/** The chip tone of a journal entry type; a manual entry is info, a reversal warning, the rest neutral. */
export function journalEntryTypeTone(type: string): StatusTone {
  return JOURNAL_ENTRY_TYPE_TONES[type] ?? 'default';
}

/** `ExchangeRateType`, `domain/ExchangeRateModel.kt` (completion contract, rates). */
export const EXCHANGE_RATE_TYPES: ReferenceTable = [
  { value: 'DAILY', label: 'Daily' },
  { value: 'CLOSING', label: 'Closing' },
];

/** `ExchangeRateStatus`, `domain/ExchangeRateModel.kt`. */
export const EXCHANGE_RATE_STATUSES: ReferenceTable = [
  { value: 'PENDING', label: 'Pending approval' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'WITHDRAWN', label: 'Withdrawn' },
  { value: 'SUPERSEDED', label: 'Superseded' },
  { value: 'REVOKED', label: 'Revoked' },
];

/** `ExchangeRateToleranceStatus`, `domain/ExchangeRateModel.kt`. */
export const EXCHANGE_RATE_TOLERANCE_STATUSES: ReferenceTable = [
  { value: 'PENDING', label: 'Pending approval' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'WITHDRAWN', label: 'Withdrawn' },
  { value: 'RETIRED', label: 'Retired' },
];

const EXCHANGE_RATE_TONES: Readonly<Record<string, StatusTone>> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'error',
};

/** The chip tone of an exchange rate or tolerance status; a closed one and an unknown one are neutral. */
export function exchangeRateTone(status: string): StatusTone {
  return EXCHANGE_RATE_TONES[status] ?? 'default';
}

/** `AccountMappingSetStatus`, `domain/AccountMappingSetModel.kt`. */
export const MAPPING_SET_STATUSES: ReferenceTable = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PENDING_APPROVAL', label: 'Pending approval' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'RETIRED', label: 'Retired' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

const MAPPING_SET_TONES: Readonly<Record<string, StatusTone>> = {
  DRAFT: 'info',
  PENDING_APPROVAL: 'warning',
  APPROVED: 'success',
};

/** The chip tone of a mapping set status; retired, cancelled and unknown are neutral. */
export function mappingSetTone(status: string): StatusTone {
  return MAPPING_SET_TONES[status] ?? 'default';
}

/** `ChartTemplateAdoptionStatus`, `domain/ChartTemplateModel.kt`. */
export const CHART_TEMPLATE_ADOPTION_STATUSES: ReferenceTable = [
  { value: 'PENDING_APPROVAL', label: 'Pending approval' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'WITHDRAWN', label: 'Withdrawn' },
];

/** `ChartTemplateStatus`, `domain/ChartTemplateModel.kt`. */
export const CHART_TEMPLATE_STATUSES: ReferenceTable = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'RETIRED', label: 'Retired' },
];

const CHART_TEMPLATE_ADOPTION_TONES: Readonly<Record<string, StatusTone>> = {
  PENDING_APPROVAL: 'warning',
  APPROVED: 'success',
  REJECTED: 'error',
};

/** The chip tone of a template request; withdrawn and unknown are neutral. */
export function adoptionTone(status: string): StatusTone {
  return CHART_TEMPLATE_ADOPTION_TONES[status] ?? 'default';
}

/** `PostingRuleVersionStatus`. The platform's `ACTIVE` only says that the version is approved: its
 * dates say whether it is in force, so the label doesn't claim it. */
export const RULE_VERSION_STATUSES: ReferenceTable = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PENDING_APPROVAL', label: 'Pending approval' },
  { value: 'ACTIVE', label: 'Approved' },
  { value: 'SUPERSEDED', label: 'Replaced' },
  { value: 'RETIRED', label: 'Retired' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

const RULE_VERSION_TONES: Readonly<Record<string, StatusTone>> = {
  DRAFT: 'info',
  PENDING_APPROVAL: 'warning',
  ACTIVE: 'success',
};

/** The chip tone of a posting-rule version status; the ended ones and unknown are neutral. */
export function ruleVersionTone(status: string): StatusTone {
  return RULE_VERSION_TONES[status] ?? 'default';
}
