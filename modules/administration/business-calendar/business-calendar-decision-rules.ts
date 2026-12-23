import { canActAtBranch, canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { canActOnBranch } from '@/modules/administration/branches/branch-rules';
import type { BranchStatus } from '@/modules/administration/branches/branch-contract';
import { businessDateDay } from '@/lib/business-date';
import type { ClosureStatus } from './business-calendar-contract';

/**
 * Which decisions a closure's record offers the caller (`docs/api/foundation-api.md`, "Business
 * Calendar (#507)"; ADR 0060 Q8). Client-safe. A decision the caller may not take is left
 * out; where the caller is what stands in the way (the proposer's own closure), or only a rejection
 * is left, the note says so.
 */

export const PROPOSE_CODE = 'business_calendar.propose';
export const APPROVE_CODE = 'business_calendar.approve';

export type ClosureDecisionKind = 'approve' | 'reject' | 'withdraw' | 'cancel';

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
const PROPOSER_CANCEL_BLOCK = 'You proposed this closure, so someone else must cancel it.';
const DATE_REACHED = "Its date has been reached, so it can't be approved any more.";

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
 * The decisions open to the caller, and the note for the one that isn't. A PENDING closure offers
 * approve and reject to a checker and withdraw to its proposer; an APPROVED one offers cancel to a
 * checker, until its date.
 */
export function openClosureDecisions(input: ClosureDecisionInput): {
  decisions: ClosureDecisionKind[];
  note: string | null;
} {
  const { status, branch, holder } = input;
  const isProposer = input.proposedBy === input.callerId;
  const checks = heldOver(holder, APPROVE_CODE, branch);
  const open = dateStillOpen(input);

  if (status === 'PENDING' && isProposer) {
    const withdraws = heldOver(holder, PROPOSE_CODE, branch);
    return {
      decisions: withdraws ? ['withdraw'] : [],
      note: withdraws || checks ? PROPOSER_BLOCK : null,
    };
  }
  if (status === 'PENDING' && checks) {
    return open
      ? { decisions: ['approve', 'reject'], note: null }
      : { decisions: ['reject'], note: DATE_REACHED };
  }
  if (status === 'APPROVED' && checks && open) {
    return isProposer
      ? { decisions: [], note: PROPOSER_CANCEL_BLOCK }
      : { decisions: ['cancel'], note: null };
  }
  return { decisions: [], note: null };
}
