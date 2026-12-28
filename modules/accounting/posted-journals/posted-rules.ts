import { withViews } from '@/auth/permission-views';
import {
  canAllAtBranch,
  canAllTenantWide,
  canAnywhere,
  canTenantWide,
  type PermissionHolder,
} from '@/auth/permissions';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { isActor } from '../people';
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

/**
 * Reversing a posting that covers several branches also needs `journal.post_inter_branch` in the
 * branch it is reversed from, tenant-wide or there (platform ADR 0061 B2).
 */
export function canPostBetweenBranches(holder: PermissionHolder, branchId: string | null): boolean {
  return canAllAtBranch(holder, withViews(['journal.post_inter_branch']), branchId);
}

/** The selected context a reversal is judged against. */
export interface ReversalContext {
  /** The selected branch's id, or `null` at All branches. */
  selectedBranchId: string | null;
  /** The name of `reversalBranchId`'s branch, when the caller resolved it (R5's sentence). */
  branchName: string | null;
  /** Who is asking: who posted a journal, or prepared it, never reverses it. */
  callerId: string;
  /** Whether they may post between branches there (`canPostBetweenBranches`). */
  interBranch: boolean;
}

/** Entry types the platform never reverses one by one (`JournalReversalService`), and what to do. */
const NOT_REVERSIBLE: Readonly<Record<string, string | undefined>> = {
  CLOSING:
    "A year-end closing journal can't be reversed. Reopen the year's final period and close it again.",
  OPENING:
    "An opening journal can't be reversed on its own. Reverse the whole batch from Opening balances.",
  APPROPRIATION:
    "A surplus appropriation journal can't be reversed on its own. Reverse the appropriation instead.",
};

/** The branch a journal is reversed from: its own, or its posting's first when it covers several. */
export function reversalBranchId(
  journal: Pick<PostedJournal, 'branchId' | 'postingJournals'>,
): string | null {
  const [primary, ...others] = journal.postingJournals;
  return primary !== undefined && others.length > 0 ? primary.branchId : journal.branchId;
}

/** What came first, for a module whose balances move with its journals: only it reverses them. */
const OWNER_NAMES: Readonly<Record<string, string | undefined>> = { shares: "the members' shares" };

/**
 * Whether the journal can be reversed from the selected context, and the note for a holder who
 * must do something else first. The refusals come in R6's order (a reversal, a closing, opening or
 * appropriation journal, an already-reversed journal, then one another module owns), then one the
 * caller posted or prepared, then R5's branch rule, and the permission a posting across branches needs.
 */
export function reversalState(
  journal: Pick<
    PostedJournal,
    | 'entryType'
    | 'branchId'
    | 'reversedByJournalEntryId'
    | 'reversedOnlyBy'
    | 'postingJournals'
    | 'postedBy'
    | 'preparedBy'
  >,
  context: ReversalContext,
): { open: boolean; note?: string } {
  if (journal.entryType === 'REVERSAL') return { open: false };

  const notReversible = NOT_REVERSIBLE[journal.entryType];
  if (notReversible !== undefined) return { open: false, note: notReversible };

  if (journal.reversedByJournalEntryId !== null) return { open: false };

  if (journal.reversedOnlyBy !== null) {
    const owner = OWNER_NAMES[journal.reversedOnlyBy] ?? 'another module';
    return {
      open: false,
      note: `This journal came from ${owner}, so it can only be reversed there.`,
    };
  }

  if (isActor(context.callerId, journal.postedBy, journal.preparedBy)) {
    return {
      open: false,
      note: 'You posted or prepared this journal, so a different person must reverse it.',
    };
  }

  const branchId = reversalBranchId(journal);
  if (branchId !== null && branchId !== context.selectedBranchId) {
    return {
      open: false,
      note:
        context.branchName === null
          ? 'This journal was posted to a branch. Select that branch to reverse it.'
          : branchId !== journal.branchId
            ? `This posting began at ${context.branchName}. Select ${context.branchName} to reverse it.`
            : `This journal was posted to ${context.branchName}. Select ${context.branchName} to reverse it.`,
    };
  }

  if (journal.postingJournals.length > 1 && !context.interBranch) {
    return {
      open: false,
      note: 'This journal is part of a posting across branches. Reversing it needs permission to post between branches.',
    };
  }

  return { open: true };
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
