import type { PackDifference, PackParameter, PackStatus, PackVersionStatus } from './pack-contract';

export const PACK_STATUS_LABELS: Record<PackStatus, string> = {
  ACTIVE: 'Active',
  RETIRED: 'Retired',
};

export const PACK_VERSION_STATUS_LABELS: Record<PackVersionStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Pending approval',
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

export interface VersionActInput {
  status: PackVersionStatus;
  /** The caller proposed this version. */
  isAuthor: boolean;
  /** The caller submitted this version. */
  isSubmitter: boolean;
  canPropose: boolean;
  canApprove: boolean;
  packRetired: boolean;
}

const AUTHOR_NOTE = 'You proposed this version, so someone else must decide it.';
const SUBMITTER_NOTE = 'You submitted this version, so someone else must decide it.';

/**
 * The acts open to the caller on a version, by status (`PACK_VERSION` rules, ADR 0060 W1), and the
 * note for a decision someone else must take. A draft's author edits, submits or withdraws; a
 * version awaiting approval is approved, returned or rejected by a holder who did not propose or
 * submit it. A retired pack refuses edit, submit and approve; the other three acts stay open.
 */
export function versionActs(input: VersionActInput): {
  acts: VersionActKind[];
  note: string | null;
} {
  if (input.status === 'DRAFT' && input.isAuthor && input.canPropose) {
    return { acts: input.packRetired ? ['withdraw'] : ['submit', 'edit', 'withdraw'], note: null };
  }
  if (input.status === 'PENDING_APPROVAL' && input.canApprove) {
    if (input.isAuthor) return { acts: [], note: AUTHOR_NOTE };
    if (input.isSubmitter) return { acts: [], note: SUBMITTER_NOTE };
    return {
      acts: input.packRetired ? ['return', 'reject'] : ['approve', 'return', 'reject'],
      note: null,
    };
  }
  return { acts: [], note: null };
}

export interface ProposeInput {
  packStatus: PackStatus;
  canPropose: boolean;
  /** The pack's newest version when it is open (DRAFT or PENDING_APPROVAL), else null. */
  openVersion: { versionNumber: number; status: PackVersionStatus } | null;
}

/**
 * Whether a new version may be proposed on the pack: with the permission, on an active pack with
 * no version in preparation. The note names the version to finish first.
 */
export function proposal(input: ProposeInput): { open: boolean; note: string | null } {
  if (!input.canPropose || input.packStatus !== 'ACTIVE') return { open: false, note: null };
  if (input.openVersion === null) return { open: true, note: null };
  return {
    open: false,
    note: `Version ${input.openVersion.versionNumber} is still ${PACK_VERSION_STATUS_LABELS[input.openVersion.status].toLowerCase()}. Finish or withdraw it first.`,
  };
}
