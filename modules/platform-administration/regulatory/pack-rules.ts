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
