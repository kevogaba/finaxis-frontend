import {
  actionableBranchIds,
  canAllTenantWide,
  canTenantWide,
  type PermissionHolder,
} from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import type { BranchIndexEntry } from '@/lib/api/lookups';
import {
  BRANCH_STATUSES,
  type BranchStatus,
} from '@/modules/administration/branches/branch-contract';
import { shortId } from '@/lib/format';
import type { ClosureStatus } from './business-calendar-contract';
import { PROPOSE_CODE } from './business-calendar-decision-rules';

export const CALENDAR_VIEW = 'business_calendar.view';

/**
 * Says what a branch-scoped reader is shown: its branches' closures and every institution-wide one.
 * Its count is then not the institution's, so the list labels it so (ADR 0060 Q8, BG-03).
 */
export const CALENDAR_SCOPED_NOTE =
  'Only closures for branches you can view, and institution-wide closures, are shown.';

export const HOLIDAYS_NOTE =
  "The public holidays of your institution's market. Every user who can view the calendar sees them.";

/** The scope a closure covers, by its branch: the whole institution when it names no branch. */
export function scopeLabel(branchId: string | null, names: ReadonlyMap<string, string>): string {
  if (branchId === null) return 'Whole institution';
  return names.get(branchId) ?? `Branch ${shortId(branchId)}`;
}

/** The closures count, labelled as the reader's own when the read is branch-scoped. */
export function closuresCountLabel(total: number, scoped: boolean): string {
  const noun = total === 1 ? 'closure' : 'closures';
  return scoped ? `${total} ${noun} you can view` : `${total} ${noun}`;
}

/** Whether the holder reads the calendar tenant-wide (every closure of the institution). */
export function sawWholeCalendar(holder: PermissionHolder): boolean {
  return canTenantWide(holder, CALENDAR_VIEW);
}

/**
 * The branch filter's options: every indexed branch for a tenant-wide reader, or only the branches a
 * branch-scoped reader's grants name, each named from the index (or its short id), by name.
 */
export function calendarBranchOptions(
  holder: PermissionHolder,
  index: ReadonlyMap<string, BranchIndexEntry>,
): { value: string; label: string }[] {
  const ids = sawWholeCalendar(holder)
    ? [...index.keys()]
    : (holder.branchPermissions?.[CALENDAR_VIEW] ?? []);
  return ids
    .map((id) => ({ value: id, label: index.get(id)?.name ?? `Branch ${shortId(id)}` }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * The branch filter's options with the applied `branch_id` among them. The list reads the branches
 * the caller may see, so a URL id it does not name (another institution's, a branch beyond the
 * index's cap, one the caller's grant does not reach) is still applied to the query: it is added
 * here, labelled with its short id, so the select shows the filter and can clear it.
 */
export function withAppliedBranch(
  options: readonly { value: string; label: string }[],
  appliedId: string | null,
): readonly { value: string; label: string }[] {
  if (appliedId === null || options.some((option) => option.value === appliedId)) return options;
  return [...options, { value: appliedId, label: `Branch ${shortId(appliedId)}` }];
}

/**
 * A branch's label in the scope picker: its name, with a status that is not ACTIVE after it (a
 * tenant-wide proposer may name a suspended branch, and the picker says so), or its short id.
 */
export function branchLabel(id: string, index: ReadonlyMap<string, BranchIndexEntry>): string {
  const entry = index.get(id);
  if (!entry) return `Branch ${shortId(id)}`;
  if (entry.status === null || entry.status === 'ACTIVE') return entry.name;
  return `${entry.name} (${entry.status.replace(/_/g, ' ').toLowerCase()})`;
}

/**
 * Whether the holder proposes at some branch (a BRANCH grant of the code). At All branches the
 * platform's route gate sees only tenant-wide grants, so such a holder proposes once a branch is
 * selected: the page says so, rather than offering no scope at all.
 */
export function holdsProposeAtBranch(holder: PermissionHolder): boolean {
  return (holder.branchPermissions?.[PROPOSE_CODE] ?? []).length > 0;
}

/** What the closure form offers as its scope: the whole institution, and the branches to name. */
export interface ProposalScope {
  /** Whether the caller may propose a closure of the whole institution (tenant-wide). */
  whole: boolean;
  /** The branches the caller may propose a closure of, by name. */
  branches: { value: string; label: string }[];
  /** Whether the index stopped at its cap, so a branch beyond it is not offered. */
  capped: boolean;
}

/**
 * The scopes a proposal may name (`canActOnBranch` per branch, through `actionableBranchIds`): the
 * whole institution only tenant-wide, and every branch the proposal is held at, by name. A
 * branch-scoped proposer gets its own branches and no whole-institution option.
 */
export function proposalScope(
  holder: PermissionHolder,
  index: ReadonlyMap<string, BranchIndexEntry>,
  capped: boolean,
): ProposalScope {
  const whole = canAllTenantWide(holder, withViews([PROPOSE_CODE]));
  const branches = actionableBranchIds(holder, PROPOSE_CODE, index.keys())
    .map((id) => ({ value: id, label: branchLabel(id, index) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return { whole, branches, capped };
}

/** The record's one-line account of a closure's status: what it does to the day. */
export function recordDescription(status: ClosureStatus): string {
  switch (status) {
    case 'PENDING':
      return 'Waiting for a second person to decide it.';
    case 'APPROVED':
      return 'Approved. The day is closed unless it is cancelled before it falls.';
    case 'REJECTED':
      return 'Rejected by a second person. It closes no day.';
    case 'WITHDRAWN':
      return 'Withdrawn by its proposer. It closes no day.';
    case 'CANCELLED':
      return 'Cancelled by a second person before its date. It closes no day.';
  }
}

/** A branch index's status as a branch status, or null when the index did not carry a known one. */
export function branchStatusOf(value: string | null): BranchStatus | null {
  return BRANCH_STATUSES.find((status) => status === value) ?? null;
}
