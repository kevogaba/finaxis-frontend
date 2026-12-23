import 'server-only';

import { canAnywhere, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { shortId } from '@/lib/format';
import { scopedBranchView } from '@/modules/administration/branches/branch-rules';
import { listBranches } from '@/modules/administration/branches/branch-service';
import type { MembershipEdit } from './components/edit-membership-dialog';
import type { MembershipDetail } from './user-contract';
import { primaryBranchHint, type SelectOption } from './user-rules';

/**
 * The Edit membership dialog's values (BG-17), for a holder who may edit it (`canEditMembership`).
 * Null for a membership that was revoked since the user read. ponytail: one page of 100 ACTIVE
 * branches by name, as the Assign-branch drawer reads them (AGENTS.md's fifth exception); a
 * branch-scoped `branch.view` lists its own (BG-03), and without one none are listed.
 */
export async function membershipEdit(
  membership: MembershipDetail,
  holder: PermissionHolder,
): Promise<MembershipEdit | null> {
  if (membership.type === 'SYSTEM' || membership.status === 'REVOKED') return null;
  const [active, index] = await Promise.all([
    canAnywhere(holder, 'branch.view')
      ? load(
          listBranches({
            status: 'ACTIVE',
            sort: { by: 'branchName', dir: 'ASC' },
            page: 0,
            size: 100,
          }),
        )
      : null,
    getBranchIndex(),
  ]);
  const listed: SelectOption[] = active?.ok
    ? active.value.items.map((branch) => ({
        id: branch.id,
        label: `${branch.branchName} (${branch.branchCode})`,
      }))
    : [];
  // The current branch stays on offer when the page didn't list it (none listed, past the page,
  // out of a scoped view, or no longer ACTIVE), so keeping it sends nothing.
  const current = membership.primaryBranchId;
  const known = current === null ? undefined : index.get(current);
  const branches =
    current === null || listed.some((option) => option.id === current)
      ? listed
      : [
          ...listed,
          { id: current, label: known ? `${known.name} (${known.code})` : shortId(current) },
        ].sort((a, b) => a.label.localeCompare(b.label));
  // A failed read says so, apart from a holder with no `branch.view`, for whom none was made.
  let read: 'listed' | 'failed' | 'unread' = 'unread';
  if (active) read = active.ok ? 'listed' : 'failed';
  return {
    membershipType: membership.type,
    primaryBranchId: current,
    branches,
    branchHint: primaryBranchHint({
      read,
      truncated: active?.ok === true && active.value.page.hasNext,
      scoped: scopedBranchView(holder),
    }),
  };
}
