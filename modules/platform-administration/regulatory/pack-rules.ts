import type { PackDifference, PackParameter, PackStatus, PackVersionStatus } from './pack-contract';

export const PACK_STATUS_LABELS: Record<PackStatus, string> = {
  ACTIVE: 'Active',
  RETIRED: 'Retired',
};

export const PACK_VERSION_STATUS_LABELS: Record<PackVersionStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Awaiting approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Withdrawn',
  SUPERSEDED: 'Superseded',
};

export const DIFF_KIND_LABELS: Record<PackDifference['kind'], string> = {
  ADDED: 'Added',
  REMOVED: 'Removed',
  CHANGED: 'Changed',
};

/** Shown above the changes of a version with no predecessor: every parameter is new to the pack. */
export const FIRST_VERSION_NOTE =
  'No approved version came before this one, so every parameter is new.';

/** Shown when the version sets no parameters (the platform keeps at least one, so this is defensive). */
export const NO_PARAMETERS_NOTE = 'This version sets no parameters.';

/** The parameters in key order, as a new array (the wire order is the platform's, not the page's). */
export function sortedPackParameters(parameters: readonly PackParameter[]): PackParameter[] {
  return [...parameters].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

export type VersionActKind = 'edit' | 'submit' | 'withdraw' | 'return' | 'reject' | 'approve';

/** One act a version offers: enabled, or disabled with the reason said on the page. */
export interface VersionOffer {
  kind: VersionActKind;
  enabled: boolean;
  reason: string | null;
}

export interface VersionOfferInput {
  status: PackVersionStatus;
  /** The caller proposed this version. */
  isAuthor: boolean;
  /** The caller submitted this version. */
  isSubmitter: boolean;
  canPropose: boolean;
  canApprove: boolean;
  packRetired: boolean;
}

const RETIRED_REASON = 'The pack is retired, so this version can no longer be changed or approved.';
const NO_PROPOSE_REASON =
  'You no longer hold the permission to propose pack versions, so you cannot submit or withdraw this draft.';
const CHECKER_REASON_AUTHOR = 'You proposed this version, so someone else must decide it.';
const CHECKER_REASON_SUBMITTER = 'You submitted this version, so someone else must decide it.';

/**
 * The acts a version record offers, by status and the caller (`PACK_VERSION` rules, ADR 0060 W1).
 * A draft's author edits, submits or withdraws; a version awaiting approval is returned, rejected or
 * approved by a holder who did not propose or submit it. A retired pack refuses edit, submit and
 * approve, and the three remaining acts stay open. Nothing else is offered.
 */
export function versionOffers(input: VersionOfferInput): VersionOffer[] {
  if (input.status === 'DRAFT' && input.isAuthor) {
    const proposing = input.canPropose ? null : NO_PROPOSE_REASON;
    const retired = input.packRetired ? RETIRED_REASON : null;
    return [
      {
        kind: 'edit',
        enabled: proposing === null && retired === null,
        reason: proposing ?? retired,
      },
      {
        kind: 'submit',
        enabled: proposing === null && retired === null,
        reason: proposing ?? retired,
      },
      { kind: 'withdraw', enabled: proposing === null, reason: proposing },
    ];
  }
  if (input.status === 'PENDING_APPROVAL' && input.canApprove) {
    if (input.isAuthor || input.isSubmitter) {
      const reason = input.isAuthor ? CHECKER_REASON_AUTHOR : CHECKER_REASON_SUBMITTER;
      return [
        { kind: 'return', enabled: false, reason },
        { kind: 'reject', enabled: false, reason },
        { kind: 'approve', enabled: false, reason },
      ];
    }
    const approveReason = input.packRetired ? RETIRED_REASON : null;
    return [
      { kind: 'approve', enabled: approveReason === null, reason: approveReason },
      { kind: 'return', enabled: true, reason: null },
      { kind: 'reject', enabled: true, reason: null },
    ];
  }
  return [];
}

export interface ProposeOfferInput {
  packStatus: PackStatus;
  canPropose: boolean;
  /** The pack's newest version when it is open (DRAFT or PENDING_APPROVAL), else null. */
  openVersion: { id: string; versionNumber: number; status: PackVersionStatus } | null;
}

/**
 * Whether a new version may be proposed on the pack, and why not (`propose`'s refusals in the
 * platform's order: the permission, then retired, then a version in preparation).
 */
export function proposeOffer(input: ProposeOfferInput): {
  enabled: boolean;
  reason: string | null;
} {
  if (!input.canPropose) {
    return { enabled: false, reason: 'You need the permission to propose pack versions.' };
  }
  if (input.packStatus !== 'ACTIVE') {
    return { enabled: false, reason: 'The pack is retired, so no version can be proposed.' };
  }
  if (input.openVersion !== null) {
    return {
      enabled: false,
      reason: `Version ${input.openVersion.versionNumber} is still ${PACK_VERSION_STATUS_LABELS[input.openVersion.status].toLowerCase()}. Finish or withdraw it first.`,
    };
  }
  return { enabled: true, reason: null };
}
