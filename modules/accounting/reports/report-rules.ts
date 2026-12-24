import { canAnywhere, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import type { PostedBranchOption } from '@/modules/accounting/posted-journals/posted-service';

const VIEW_CODE = 'accounting_report.view';

const NOTE_SCOPED =
  "You can see your branches' figures only. Institution-level postings and other branches aren't included.";
const NOTE_DROPPED = "That branch isn't in your branch list, so every branch is shown.";
const WINDOW_INVERTED =
  'The end date is before the start date. Change the dates to see the report.';
const WINDOW_TOO_WIDE = 'A report covers at most 366 days. Narrow the dates.';
const PERIOD_TOO_WIDE =
  "This fiscal period is longer than 366 days, so it can't be reported as one window. Use dates instead.";
const UNBALANCED =
  "The ledger doesn't balance for this scope, so the report isn't shown. It needs investigating before the figures can be trusted.";
const UNRECONCILED =
  "This statement doesn't agree with the ledger, so it isn't shown. The ledger needs investigating before the figures can be trusted.";

/** A client-side window the platform would refuse (R6), in the sentence the page shows for it. */
export function windowProblemMessage(
  problem: 'inverted' | 'tooWide',
  periodScoped: boolean,
): string {
  if (problem === 'inverted') return WINDOW_INVERTED;
  return periodScoped ? PERIOD_TOO_WIDE : WINDOW_TOO_WIDE;
}

/** Reading a report needs `accounting_report.view` where the platform checks it: anywhere (R2). */
export function canReadReports(holder: PermissionHolder): boolean {
  return canAnywhere(holder, VIEW_CODE);
}

/** The branches a reader sees reports for: every branch tenant-wide, else the BRANCH grants' ids. */
export function reportScope(holder: PermissionHolder): {
  tenantWide: boolean;
  branchIds: readonly string[];
} {
  return {
    tenantWide: canTenantWide(holder, VIEW_CODE),
    branchIds: holder.branchPermissions?.[VIEW_CODE] ?? [],
  };
}

/**
 * The branch a report filters by (R3, slice 5's rule). A tenant-wide reader keeps a branch it can
 * see and otherwise gets All branches, `dropped` when the URL named one it cannot see. A scoped
 * reader gets a branch of its own: the requested one, else the selected branch, else the first.
 */
export function resolveReportBranch(
  requested: string | null,
  scope: { tenantWide: boolean; branchIds: readonly string[] },
  options: readonly PostedBranchOption[],
  selectedBranchId: string | null,
): { branchId: string | null; dropped: boolean } {
  const offered = new Set(options.map((option) => option.value));
  if (requested !== null && offered.has(requested)) return { branchId: requested, dropped: false };
  if (scope.tenantWide) return { branchId: null, dropped: requested !== null };
  if (selectedBranchId !== null && offered.has(selectedBranchId)) {
    return { branchId: selectedBranchId, dropped: false };
  }
  return { branchId: options[0]?.value ?? null, dropped: false };
}

/**
 * The notes a report shows under its toolbar (R3), in order: the scoped reader's note, the note
 * that a branch-filtered figure excludes institution-level postings, then the dropped branch.
 */
export function reportNotes(input: {
  scope: { tenantWide: boolean; branchIds: readonly string[] };
  branchId: string | null;
  branchName: string | null;
  dropped: boolean;
}): readonly string[] {
  const notes: string[] = [];
  if (!input.scope.tenantWide) notes.push(NOTE_SCOPED);
  if (input.branchId !== null) {
    notes.push(
      `Figures for ${input.branchName ?? 'this branch'} only. Institution-level postings aren't included.`,
    );
  }
  if (input.dropped) notes.push(NOTE_DROPPED);
  return notes;
}

/**
 * The sentence for a failed report read (R16, R6), matched with or without the `accounting.`
 * prefix. `null` for a code with no named sentence, which the page shows as an error. The
 * `forbidden` kind renders as the no-permission state, the `warning` kind as an alert.
 */
export function reportProblem(
  code: string | null,
  context: { periodScoped: boolean },
): { kind: 'forbidden' | 'warning'; message: string } | null {
  if (code === null) return null;
  const bare = code.startsWith('accounting.') ? code.slice('accounting.'.length) : code;
  switch (bare) {
    case 'report_range_invalid':
      return { kind: 'warning', message: WINDOW_INVERTED };
    case 'report_range_too_wide':
      return { kind: 'warning', message: context.periodScoped ? PERIOD_TOO_WIDE : WINDOW_TOO_WIDE };
    case 'report_scope_invalid':
      return { kind: 'warning', message: 'Choose either a fiscal period or dates.' };
    case 'fiscal_period_not_found':
      return { kind: 'warning', message: "That fiscal period doesn't exist. Use dates instead." };
    case 'branch_not_in_organisation':
      return { kind: 'warning', message: "That branch isn't part of your organisation." };
    case 'trial_balance_unbalanced':
    case 'balance_sheet_unbalanced':
      return { kind: 'warning', message: UNBALANCED };
    case 'cash_flow_unreconciled':
    case 'changes_in_equity_unreconciled':
      return { kind: 'warning', message: UNRECONCILED };
    case 'classification_pack_missing':
      return {
        kind: 'warning',
        message:
          "Your organisation has no regulatory pack in force, so this statement can't be produced.",
      };
    case 'statement_accounts_unclassified':
      return {
        kind: 'warning',
        message:
          'Some accounts have no line on this statement yet. It can be shown once every account has one.',
      };
    case 'classification_not_applicable':
      return {
        kind: 'warning',
        message:
          'An equity account is on a cash line, so the cash figures would be wrong. It needs a line from another section before the statement can be shown.',
      };
    case 'statement_language_unavailable':
      return {
        kind: 'warning',
        message: "This statement isn't available in that language. Choose another one.",
      };
    case 'functional_currency_unavailable':
      return {
        kind: 'warning',
        message: "Your organisation has no functional currency yet, so reports can't be produced.",
      };
    case 'forbidden':
      return { kind: 'forbidden', message: "You can't read reports for this branch." };
    default:
      return null;
  }
}

/** Whether a refusal is about accounts without a line, which the unclassified list names. */
export function isUnclassifiedRefusal(code: string | null): boolean {
  return code === 'accounting.statement_accounts_unclassified';
}

/**
 * The account balance card on the chart record (R17): tenant-wide readers see All branches; a
 * scoped reader sees its selected branch when it holds the view there. `null` shows no card.
 */
export function balanceScope(
  holder: PermissionHolder,
  selectedBranchId: string | null,
): { branchId: string | null } | null {
  if (canTenantWide(holder, VIEW_CODE)) return { branchId: null };
  const branches = holder.branchPermissions?.[VIEW_CODE] ?? [];
  if (selectedBranchId !== null && branches.includes(selectedBranchId)) {
    return { branchId: selectedBranchId };
  }
  return null;
}
