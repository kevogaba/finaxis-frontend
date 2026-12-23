import { withViews } from '@/auth/permission-views';
import {
  canAllTenantWide,
  canAnywhere,
  canTenantWide,
  type PermissionHolder,
} from '@/auth/permissions';
import { fromWireDate } from '@/lib/accounting/wire-date';
import type { PostedJournal } from './posted-contract';

const VIEW_CODE = 'journal.view';

/** Reading posted journals needs `journal.view` where the platform checks it: anywhere (R4). */
export function canReadPostedJournals(holder: PermissionHolder): boolean {
  return canAnywhere(holder, VIEW_CODE);
}

/**
 * The branches a reader sees posted journals for (R4). Tenant-wide, every branch; a branch-scoped
 * reader gets only the ACTIVE branches its `journal.view` grants name.
 */
export function postedJournalScope(holder: PermissionHolder): {
  tenantWide: boolean;
  branchIds: readonly string[];
} {
  return {
    tenantWide: canTenantWide(holder, VIEW_CODE),
    branchIds: holder.branchPermissions?.[VIEW_CODE] ?? [],
  };
}

/**
 * Reversal is tenant-wide (R1, Assumption 5): the route gate and the service both check
 * `journal.reverse` with its view `journal.view` tenant-wide, so a branch grant never counts.
 */
export function canReverseJournals(holder: PermissionHolder): boolean {
  return canAllTenantWide(holder, withViews(['journal.reverse']));
}

/** The prior-period break-glass (`journal.post_prior_period`), checked tenant-wide (R7). */
export function canPostPriorPeriod(holder: PermissionHolder): boolean {
  return canAllTenantWide(holder, withViews(['journal.post_prior_period']));
}

/** The selected context a reversal is judged against, and the journal's references resolved for it. */
export interface ReversalContext {
  /** The selected branch's id, or `null` at All branches. */
  selectedBranchId: string | null;
  /** The name of the journal's branch, when the caller resolved it (R5's sentence). */
  branchName: string | null;
  /** The entry number of the journal that reversed this one, when it could be read (R6). */
  reversedByNumber: string | null;
}

/** Entry types the platform never reverses one by one (`JournalReversalService`), and what to do. */
const NOT_REVERSIBLE: Readonly<Record<string, string | undefined>> = {
  CLOSING:
    "A year-end closing journal can't be reversed. Reopen the year's final period and close it again.",
  OPENING:
    "An opening journal can't be reversed on its own. Reverse the whole batch from Opening balances.",
};

/**
 * Whether the journal can be reversed from the selected context. The refusals come in R6's order
 * (a reversal, a closing or opening journal, then an already-reversed journal) and then R5's branch rule, which is the only one
 * that sets `changeBranch`. Self-reversal is not pre-empted: the wire carries no poster (AG-18).
 */
export function reversalState(
  journal: Pick<PostedJournal, 'entryType' | 'branchId' | 'reversedByJournalEntryId'>,
  context: ReversalContext,
): { allowed: boolean; reason?: string; changeBranch?: boolean } {
  if (journal.entryType === 'REVERSAL') {
    return {
      allowed: false,
      reason: "A reversal can't be reversed. Post a new journal to correct it.",
    };
  }

  const notReversible = NOT_REVERSIBLE[journal.entryType];
  if (notReversible !== undefined) return { allowed: false, reason: notReversible };

  if (journal.reversedByJournalEntryId !== null) {
    return {
      allowed: false,
      reason:
        context.reversedByNumber === null
          ? 'This journal is already reversed.'
          : `This journal is already reversed by journal ${context.reversedByNumber}.`,
    };
  }

  if (journal.branchId !== null && journal.branchId !== context.selectedBranchId) {
    const reason =
      context.branchName === null
        ? 'This journal was posted to a branch. Select that branch to reverse it.'
        : `This journal was posted to ${context.branchName}. Select ${context.branchName} to reverse it.`;
    return { allowed: false, reason, changeBranch: true };
  }

  return { allowed: true };
}

/** The reversal dialog's posting-date rule (R7). */
export interface ReversalDateRule {
  /** Whether the Posting date field is shown (the holder has the prior-period permission). */
  field: boolean;
  /** The earliest date the field accepts: the original's posting date, as ISO. */
  min: string;
  /** The latest date the field accepts: the business date as ISO, or `null` when unreadable. */
  max: string | null;
  /** The business date as ISO, or `null` when unreadable. */
  businessDate: string | null;
}

/**
 * The reversal date field's rule (R7): shown only to a holder with the prior-period permission,
 * bounded below by the original's posting date and above by the business date.
 */
export function reversalDateRule(
  journal: Pick<PostedJournal, 'postingDate'>,
  businessDateWire: string | null,
  priorPeriodAllowed: boolean,
): ReversalDateRule {
  const businessDate = businessDateWire === null ? null : fromWireDate(businessDateWire);
  return {
    field: priorPeriodAllowed,
    min: fromWireDate(journal.postingDate),
    max: businessDate,
    businessDate,
  };
}
