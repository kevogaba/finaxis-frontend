import { can, canActAtBranch, canAllAtBranch, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { humanizeEnum } from '@/components/data-display/status-chip';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { MEMBER_APPROVE, MEMBER_CAPTURE, MEMBER_IDENTITY_VERIFY } from '../members-permissions';
import type { MemberRecord } from '../record/member-record-contract';
import { isErased } from './application-rules';

/** What somebody can do to a whole application, beside filling it in. */
export type ApplicationAct =
  'submit' | 'complete-checks' | 'approve' | 'admit' | 'reject' | 'return' | 'withdraw';

type Application = Pick<
  MemberRecord,
  'status' | 'homeBranchId' | 'erasedAt' | 'createdBy' | 'submittedBy'
>;

const holdsAtHome = (holder: PermissionHolder, code: string, { homeBranchId }: Application) =>
  canAllAtBranch(holder, withViews([code]), homeBranchId);

/** The two checks that keep who started an application from handling it further, as the society set
 * them; `unknown` where they can't be read, and then the platform's refusal explains. */
export interface ApplicationSwitches {
  /** Checking its identity numbers. */
  verification: SwitchState;
  /** Returning, rejecting, approving and admitting it. */
  applications: SwitchState;
}
const BOTH_ON: ApplicationSwitches = { verification: 'on', applications: 'on' };

/** Whether this person started or submitted the application. */
export const isOwnApplication = (
  member: Pick<Application, 'createdBy' | 'submittedBy'>,
  userId: string | undefined,
) => userId !== undefined && (member.createdBy === userId || member.submittedBy === userId);

/** Whether this person may take the next step: somebody else, or anybody once the society turned
 * that check off (`MemberApplicationLock.requireSecondPerson`). */
const mayGoOn = (member: Application, userId: string | undefined, secondPerson: SwitchState) =>
  userId !== undefined && (secondPerson !== 'on' || !isOwnApplication(member, userId));

const awaitsChecksOf = (
  member: Application,
  userId: string | undefined,
  holder: PermissionHolder,
  { verification }: ApplicationSwitches,
) =>
  member.status === 'SUBMITTED' &&
  !isErased(member) &&
  mayGoOn(member, userId, verification) &&
  holdsAtHome(holder, MEMBER_IDENTITY_VERIFY, member);

/** What `member.approve` lets somebody do at each stage. */
const DECISIONS: Readonly<Record<string, readonly ApplicationAct[]>> = {
  SUBMITTED: ['return'],
  UNDER_REVIEW: ['approve', 'reject', 'return'],
  APPROVED: ['admit'],
};

const decisionsFor = (
  member: Application,
  userId: string | undefined,
  holder: PermissionHolder,
  { applications }: ApplicationSwitches,
): readonly ApplicationAct[] =>
  !isErased(member) &&
  mayGoOn(member, userId, applications) &&
  holdsAtHome(holder, MEMBER_APPROVE, member)
    ? (DECISIONS[member.status] ?? [])
    : [];

/** Whether this person can check a submitted application's identity numbers now. */
export const canVerify = (
  member: Application,
  userId: string | undefined,
  holder: PermissionHolder,
  switches: ApplicationSwitches = BOTH_ON,
) => awaitsChecksOf(member, userId, holder, switches) && can(holder, MEMBER_IDENTITY_VERIFY);

const IN_SOCIETY: readonly string[] = ['ACTIVE', 'DORMANT', 'SUSPENDED'];

/**
 * Whether this person can check the numbers of a member an import brought in. Nobody else in the
 * society has one still to be checked: an application's are before it is approved, and a change's
 * when it is. The platform refuses whoever uploaded or approved the import
 * (`MemberImporterExclusion`).
 */
export const verifiesImported = (
  member: Omit<Application, 'createdBy' | 'submittedBy'> & Pick<MemberRecord, 'importBatchId'>,
  holder: PermissionHolder,
) =>
  member.importBatchId !== null &&
  IN_SOCIETY.includes(member.status) &&
  !isErased(member) &&
  canAllAtBranch(holder, withViews([MEMBER_IDENTITY_VERIFY]), member.homeBranchId) &&
  can(holder, MEMBER_IDENTITY_VERIFY);

/** What stands between this person and their part of an application, where they can act on it. */
export function branchNote(
  member: Application,
  userId: string | undefined,
  holder: PermissionHolder,
  switches: ApplicationSwitches = BOTH_ON,
): string | undefined {
  const choose = 'choose its branch at the top of the page.';
  if (awaitsChecksOf(member, userId, holder, switches) && !can(holder, MEMBER_IDENTITY_VERIFY)) {
    return `To check this application, ${choose}`;
  }
  if (decisionsFor(member, userId, holder, switches).length > 0 && !can(holder, MEMBER_APPROVE)) {
    return `To decide on this application, ${choose}`;
  }
  return undefined;
}

/**
 * What this person can do to an application now. The platform checks each code at the home branch,
 * and the route in the selected context too (BG-03). A withdrawal is the author's with
 * `member.capture`, and anyone else's with `member.approve`; its route takes either.
 */
export function applicationActs(
  member: Application,
  userId: string | undefined,
  holder: PermissionHolder,
  switches: ApplicationSwitches = BOTH_ON,
): ApplicationAct[] {
  if (isErased(member)) return [];
  const mayWithdraw = (code: string) =>
    canActAtBranch(holder, code, member.homeBranchId, [MEMBER_CAPTURE, MEMBER_APPROVE]);
  const isAuthor = userId !== undefined && member.createdBy === userId;
  const acts: ApplicationAct[] = can(holder, MEMBER_APPROVE)
    ? [...decisionsFor(member, userId, holder, switches)]
    : [];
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
  IMPORT_ACTIVE: 'Imported',
  IMPORT_DORMANT: 'Imported',
  IMPORT_EXITED: 'Imported',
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
