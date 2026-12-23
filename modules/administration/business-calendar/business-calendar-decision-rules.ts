import { canActAtBranch, canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { canActOnBranch } from '@/modules/administration/branches/branch-rules';
import type { BranchStatus } from '@/modules/administration/branches/branch-contract';
import { businessDateDay } from '@/lib/business-date';
import type { ClosureStatus } from './business-calendar-contract';

/**
 * Which decisions a closure's record offers the caller (`docs/api/foundation-api.md`, "Business
 * Calendar (#507)"; ADR 0060 Q8). Client-safe. A decision the caller does not hold is left out; one
 * the caller holds but is blocked from (the proposer's own closure, a date already reached) is shown
 * disabled with its reason, as the authority-limit record does.
 */

export const PROPOSE_CODE = 'business_calendar.propose';
export const APPROVE_CODE = 'business_calendar.approve';

export type ClosureDecisionKind = 'approve' | 'reject' | 'withdraw' | 'cancel';

export interface ClosureDecisionOffer {
  kind: ClosureDecisionKind;
  enabled: boolean;
  /** Said under the disabled action; null when it is enabled. */
  reason: string | null;
}

export interface ClosureDecisionInput {
  status: ClosureStatus;
  /** The closure's date as the platform sends it, `dd-MM-yyyy`. */
  closureDate: string;
  /**
   * The branch the closure names, or null for the whole institution. `status` is null when the
   * branch index did not give it (no branch.view, a failed read, or beyond the index's cap).
   */
  branch: { id: string; status: BranchStatus | null } | null;
  proposedBy: string;
  callerId: string;
  holder: PermissionHolder;
  /** The institution's business date (`dd-MM-yyyy`), or null when it could not be read. */
  businessDate: string | null;
}

export const PROPOSER_BLOCK = 'You proposed this closure, so someone else must decide it.';
const DATE_REACHED = "Its date has been reached, so it can't be decided now.";

/**
 * Whether the caller holds `code` over the closure's scope. The whole institution needs the code
 * tenant-wide. A branch with a known status goes through `canActOnBranch`, so a grant counts only
 * at an ACTIVE branch, and a non-ACTIVE branch counts tenant-wide only. A branch whose status is
 * unknown is judged by the caller's grant at that branch (`canActAtBranch`): the platform refuses
 * a grant at a non-ACTIVE branch, so the answer is only offered here, never relied on.
 */
function heldOver(
  holder: PermissionHolder,
  code: string,
  branch: ClosureDecisionInput['branch'],
): boolean {
  if (branch === null) return canAllTenantWide(holder, withViews([code]));
  if (branch.status === null) return canActAtBranch(holder, code, branch.id);
  return canActOnBranch(holder, code, { id: branch.id, status: branch.status });
}

/** Whether the closure's date still lies after the business date (unknown counts as open). */
function dateStillOpen(input: ClosureDecisionInput): boolean {
  if (input.businessDate === null) return true;
  const closure = businessDateDay(input.closureDate);
  const today = businessDateDay(input.businessDate);
  return closure === null || today === null || closure > today;
}

/**
 * The decisions on offer, in the order the record shows them. A PENDING closure offers approve and
 * reject to a checker and withdraw to its proposer; an APPROVED one offers cancel to a checker.
 */
export function closureDecisionOffers(input: ClosureDecisionInput): ClosureDecisionOffer[] {
  const { status, branch, holder, proposedBy, callerId } = input;
  const isProposer = proposedBy === callerId;
  const offers: ClosureDecisionOffer[] = [];
  const checkerOpen = heldOver(holder, APPROVE_CODE, branch);
  const open = dateStillOpen(input);

  if (status === 'PENDING' && checkerOpen) {
    offers.push({
      kind: 'approve',
      enabled: !isProposer && open,
      reason: isProposer ? PROPOSER_BLOCK : open ? null : DATE_REACHED,
    });
    offers.push({
      kind: 'reject',
      enabled: !isProposer,
      reason: isProposer ? PROPOSER_BLOCK : null,
    });
  }
  if (status === 'PENDING' && isProposer && heldOver(holder, PROPOSE_CODE, branch)) {
    offers.push({ kind: 'withdraw', enabled: true, reason: null });
  }
  if (status === 'APPROVED' && checkerOpen) {
    offers.push({
      kind: 'cancel',
      enabled: !isProposer && open,
      reason: isProposer ? PROPOSER_BLOCK : open ? null : DATE_REACHED,
    });
  }
  return offers;
}
