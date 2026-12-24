import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { shortId } from '@/lib/format';
import type { BranchIndexEntry } from './lookups';

export interface BranchOption {
  value: string;
  label: string;
}

/**
 * The Branch filter's options for a target-aware read (BG-03): every indexed branch for a holder of
 * `viewCode` tenant-wide, or only the branches a branch-scoped reader's grants of it name, each
 * named from the index (or its short id), by name.
 */
export function viewableBranchOptions(
  holder: PermissionHolder,
  viewCode: string,
  index: ReadonlyMap<string, BranchIndexEntry>,
): BranchOption[] {
  const ids = canTenantWide(holder, viewCode)
    ? [...index.keys()]
    : (holder.branchPermissions?.[viewCode] ?? []);
  return ids
    .map((id) => ({ value: id, label: index.get(id)?.name ?? `Branch ${shortId(id)}` }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * The options with the applied `branch_id` among them. A URL id the options do not name (another
 * institution's, a branch beyond the index's cap, one the caller's grant does not reach) is still
 * applied to the query: it is added here, labelled with its short id, so the select shows the filter
 * and can clear it.
 */
export function withAppliedBranch(
  options: readonly BranchOption[],
  appliedId: string | null,
): readonly BranchOption[] {
  if (appliedId === null || options.some((option) => option.value === appliedId)) return options;
  return [...options, { value: appliedId, label: `Branch ${shortId(appliedId)}` }];
}
