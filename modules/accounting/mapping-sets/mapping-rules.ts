import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { isSameUser } from '@/modules/administration/approvals/maker-checker';
import type { MappingSet } from './mapping-contract';

export type MappingSetAction = 'edit' | 'submit' | 'approve' | 'return' | 'cancel' | 'retire';
export type MappingSetTransition = Exclude<MappingSetAction, 'edit'>;

const VIEW = 'account_mapping.view';
const PROPOSE = 'account_mapping.propose';
const APPROVE = 'account_mapping.approve';

/** Why another preparer can't work on a draft. */
export const ONLY_AUTHOR = 'Only the person who created this draft can change or submit it.';

/** Every mapping route checks its code and the paired views tenant-wide. */
const holds = (holder: PermissionHolder, code: string) =>
  canAllTenantWide(holder, withViews([code]));

export function canReadMappingSets(holder: PermissionHolder): boolean {
  return canTenantWide(holder, VIEW);
}

export function canProposeMappingSet(holder: PermissionHolder): boolean {
  return holds(holder, PROPOSE);
}

/**
 * What this person may do with the set now, and the note when the next step is someone else's.
 * The status and the role rule an action in, then the platform's person checks: a draft is changed
 * and submitted by its author, never approved by its author or submitter, and never retired by its
 * approver. A return has no second-person check. The platform decides again.
 */
export function mappingSetNextSteps(
  holder: PermissionHolder,
  set: MappingSet,
  callerId: string | null,
): { actions: MappingSetAction[]; note?: string } {
  const proposes = holds(holder, PROPOSE);
  const approves = holds(holder, APPROVE);
  const isAuthor = isSameUser(set.createdBy, callerId);

  if (set.status === 'DRAFT') {
    if (proposes && isAuthor) return { actions: ['edit', 'submit', 'cancel'] };
    return {
      actions: approves ? ['cancel'] : [],
      ...(proposes ? { note: ONLY_AUTHOR } : {}),
    };
  }
  if (set.status === 'PENDING_APPROVAL' && approves) {
    return isAuthor || isSameUser(set.submittedBy, callerId)
      ? {
          actions: ['return'],
          note: 'You prepared this set, so someone else must approve it.',
        }
      : { actions: ['approve', 'return'] };
  }
  if (set.status === 'APPROVED' && approves) {
    return isSameUser(set.decidedBy, callerId)
      ? { actions: [], note: 'You approved this set, so someone else must retire it.' }
      : { actions: ['retire'] };
  }
  return { actions: [] };
}

export function isMappingSetNotFound(code: string | null): boolean {
  return code === 'accounting.mapping_set_not_found' || code === 'resource_not_found';
}
