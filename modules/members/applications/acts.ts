import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { MEMBER_APPROVE, MEMBER_CAPTURE } from '../members-permissions';
import type { MemberRecord } from '../record/member-record-contract';
import { isErased } from './application-rules';

/** What somebody can do to a whole application, beside filling it in. */
export type ApplicationAct = 'submit' | 'withdraw';

type Application = Pick<MemberRecord, 'status' | 'homeBranchId' | 'displayName' | 'createdBy'>;

/**
 * What this person can do to an application now. The platform checks each code at the home branch,
 * and the route in the selected context too (BG-03). A withdrawal is the author's with
 * `member.capture`, and anyone else's with `member.approve`; its route takes either.
 */
export function applicationActs(
  member: Application,
  userId: string | undefined,
  holder: PermissionHolder,
): ApplicationAct[] {
  if (isErased(member)) return [];
  const mayWithdraw = (code: string) =>
    canActAtBranch(holder, code, member.homeBranchId, [MEMBER_CAPTURE, MEMBER_APPROVE]);
  const isAuthor = userId !== undefined && member.createdBy === userId;
  const acts: ApplicationAct[] = [];
  if (
    (member.status === 'DRAFT' || member.status === 'APPROVED') &&
    ((isAuthor && mayWithdraw(MEMBER_CAPTURE)) || mayWithdraw(MEMBER_APPROVE))
  ) {
    acts.push('withdraw');
  }
  return acts;
}

const TRANSITIONS: Readonly<Record<string, string>> = {
  SUBMIT: 'Submitted for checking',
  WITHDRAW: 'Withdrawn',
  VERIFY: 'Identity checked',
  RETURN_UNVERIFIED: 'Sent back to be corrected',
  RETURN: 'Sent back to be corrected',
  REJECT: 'Rejected',
  APPROVE: 'Approved',
  ADMIT: 'Admitted',
  WITHDRAW_APPROVED: 'Withdrawn',
  MARK_DORMANT: 'Became dormant',
  REACTIVATE: 'Active again',
  SUSPEND: 'Suspended',
  LIFT_SUSPENSION: 'Suspension lifted',
  REQUEST_EXIT: 'Asked to leave',
  REQUEST_EXIT_DORMANT: 'Asked to leave',
  REQUEST_EXIT_SUSPENDED: 'Asked to leave',
  WITHDRAW_EXIT_TO_ACTIVE: 'Decided to stay',
  WITHDRAW_EXIT_TO_DORMANT: 'Decided to stay',
  WITHDRAW_EXIT_TO_SUSPENDED: 'Decided to stay',
  COMPLETE_EXIT: 'Left',
};

/** What a step of the member's history was (`MemberTransition`). */
export const transitionLabel = (transition: string) =>
  TRANSITIONS[transition] ?? humanizeEnum(transition);

const REASON_LABELS: Readonly<Record<string, string>> = {
  DRAFT: 'Sent back because',
  REJECTED: 'Rejected because',
  WITHDRAWN: 'Withdrawn because',
};

/** What a member's current reason explains. */
export const reasonLabel = (status: string) => REASON_LABELS[status] ?? 'Reason';
