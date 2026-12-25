import { can, canAllAtBranch, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { isErased } from '../applications/application-rules';
import { CONSENT_RECORD } from '../members-permissions';
import type { MemberRecord } from '../record/member-record-contract';

export type ConsentBlock = 'erased' | 'no-access' | 'select-branch';

/** Why this person can't record this member's answer, or `null` when they can. The platform checks
 * the code at the home branch, and the route in the selected context too (BG-03). */
export function consentBlock(
  member: Pick<MemberRecord, 'displayName' | 'homeBranchId'>,
  holder: PermissionHolder,
): ConsentBlock | null {
  if (!canAllAtBranch(holder, withViews([CONSENT_RECORD]), member.homeBranchId)) return 'no-access';
  if (isErased(member)) return 'erased';
  return can(holder, CONSENT_RECORD) ? null : 'select-branch';
}
