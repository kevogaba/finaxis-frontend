import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { isSameUser } from '@/modules/administration/approvals/maker-checker';
import type { MappingSet } from './mapping-contract';

export type MappingSetAction = 'edit' | 'submit' | 'approve' | 'return' | 'cancel' | 'retire';
export type MappingSetTransition = Exclude<MappingSetAction, 'edit'>;

const VIEW = 'account_mapping.view';
const PROPOSE = 'account_mapping.propose';
const APPROVE = 'account_mapping.approve';

/** The status each action needs. */
const STATUS: Record<MappingSetAction, string> = {
  edit: 'DRAFT',
  submit: 'DRAFT',
  approve: 'PENDING_APPROVAL',
  return: 'PENDING_APPROVAL',
  cancel: 'DRAFT',
  retire: 'APPROVED',
};

/** Every mapping route checks its code and the paired views tenant-wide. */
const holds = (holder: PermissionHolder, code: string) =>
  canAllTenantWide(holder, withViews([code]));

export function canReadMappingSets(holder: PermissionHolder): boolean {
  return canTenantWide(holder, VIEW);
}

export function canProposeMappingSet(holder: PermissionHolder): boolean {
  return holds(holder, PROPOSE);
}

/** Whether the action is worth showing to this person at all. Cancel takes either code; the person
 * rule below narrows it. */
export function mappingSetActionPermitted(
  holder: PermissionHolder,
  action: MappingSetAction,
): boolean {
  switch (action) {
    case 'edit':
    case 'submit':
      return holds(holder, PROPOSE);
    case 'cancel':
      return holds(holder, PROPOSE) || holds(holder, APPROVE);
    case 'approve':
    case 'return':
    case 'retire':
      return holds(holder, APPROVE);
  }
}

/** Why this person may not act on this set, in the platform's order after the status. */
function personBlock(
  holder: PermissionHolder,
  set: MappingSet,
  action: MappingSetAction,
  callerId: string | null,
): string | null {
  const isAuthor = isSameUser(set.createdBy, callerId);
  switch (action) {
    case 'edit':
      return isAuthor ? null : 'Only the person who created this draft can change it.';
    case 'submit':
      return isAuthor ? null : 'Only the person who created this draft can submit it.';
    case 'cancel':
      return isAuthor || holds(holder, APPROVE)
        ? null
        : 'Only the person who created this draft, or an approver, can cancel it.';
    case 'approve':
      return isAuthor || isSameUser(set.submittedBy, callerId)
        ? 'You prepared this set, so someone else must approve it.'
        : null;
    case 'retire':
      return isSameUser(set.decidedBy, callerId)
        ? 'You approved this set, so someone else must retire it.'
        : null;
    case 'return':
      return null;
  }
}

/**
 * Whether `action` can run now on this set by this person, and why not. `null` when the set's status
 * or the person's role rules it out altogether, so it isn't shown. The platform decides again.
 */
export function mappingSetActionState(
  holder: PermissionHolder,
  set: MappingSet,
  action: MappingSetAction,
  callerId: string | null,
): { allowed: true } | { allowed: false; reason: string } | null {
  if (set.status !== STATUS[action] || !mappingSetActionPermitted(holder, action)) return null;
  const reason = personBlock(holder, set, action, callerId);
  return reason === null ? { allowed: true } : { allowed: false, reason };
}

export function isMappingSetNotFound(code: string | null): boolean {
  return code === 'accounting.mapping_set_not_found' || code === 'resource_not_found';
}
