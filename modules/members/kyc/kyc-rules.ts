import { can, canAllAtBranch, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { MEMBER_CAPTURE, MEMBER_CHANGE_APPROVE } from '../members-permissions';
import type { MemberRecord } from '../record/member-record-contract';
import type { GuarantorEligibility, KycReview, MemberStanding } from './kyc-contract';

export type KycAct = 'submit' | 'withdraw' | 'approve' | 'return';

type Reviewed = Pick<MemberRecord, 'status' | 'homeBranchId' | 'pendingChangeId'>;
type Review = Pick<KycReview, 'status' | 'submittedBy'>;

const REVIEWABLE = ['ACTIVE', 'DORMANT', 'SUSPENDED'];
/** What the platform refuses while a change waits, or once the member is leaving. */
const JUDGED: readonly KycAct[] = ['submit', 'approve'];

/** What this person could do to a review with the right branch selected, and nothing in the way. */
function possibleActs(
  review: Review,
  { homeBranchId }: Reviewed,
  userId: string | undefined,
  holder: PermissionHolder,
): { code: string; acts: KycAct[] } | null {
  if (userId === undefined) return null;
  const own = review.submittedBy === userId;
  const possible: { code: string; acts: KycAct[] } | null =
    review.status === 'DUE'
      ? { code: MEMBER_CAPTURE, acts: ['submit'] }
      : review.status !== 'PENDING_APPROVAL'
        ? null
        : own
          ? { code: MEMBER_CAPTURE, acts: ['withdraw'] }
          : { code: MEMBER_CHANGE_APPROVE, acts: ['approve', 'return'] };
  return possible && canAllAtBranch(holder, withViews([possible.code]), homeBranchId)
    ? possible
    : null;
}

/**
 * What this person can do to a member's review now. Never both sides of it: who submitted it takes
 * it back, and somebody else decides.
 */
export function kycActs(
  review: Review,
  member: Reviewed,
  userId: string | undefined,
  holder: PermissionHolder,
): KycAct[] {
  const possible = possibleActs(review, member, userId, holder);
  if (possible === null || !can(holder, possible.code)) return [];
  const judged = member.pendingChangeId === null && REVIEWABLE.includes(member.status);
  return possible.acts.filter((act) => judged || !JUDGED.includes(act));
}

/** What stands between this person and the review, where they could act on it. */
export function kycNote(
  review: Review,
  member: Reviewed,
  userId: string | undefined,
  holder: PermissionHolder,
): string | undefined {
  const possible = possibleActs(review, member, userId, holder);
  if (possible === null) return undefined;
  if (!can(holder, possible.code)) {
    return 'To act on this review, choose the member’s branch at the top of the page.';
  }
  if (member.pendingChangeId !== null) {
    return 'A change to this member is waiting for a second person. The review goes on once it is decided. See it under Changes.';
  }
  return possible.acts.includes('withdraw')
    ? 'You submitted this review, so somebody else has to approve it.'
    : undefined;
}

const LIMITS: Readonly<Record<string, string>> = {
  DORMANT: 'The member is dormant.',
  SUSPENDED: 'The member is suspended.',
  EXITING: 'The member is leaving.',
  KYC_EXPIRED:
    'Their KYC is out of date: a review is overdue, or an identity number or document has expired.',
  SIGNATORIES_INSUFFICIENT: 'Too few of the signatories can sign now.',
};
const SAYS_WHY = ['DORMANT', 'SUSPENDED', 'EXITING'];

/** What limits what a member can do, a sentence each. */
export const standingLimits = (reasons: readonly string[]): string[] =>
  reasons
    .filter((reason) => reason !== 'NOT_ACTIVE' || !reasons.some((each) => SAYS_WHY.includes(each)))
    .map((reason) =>
      reason === 'NOT_ACTIVE'
        ? 'The member is not active.'
        : (LIMITS[reason] ?? `${humanizeEnum(reason)}.`),
    );

/** Whether a member can guarantee a loan. What already limits them is said above it. */
export function guarantorText(
  { eligible, reasons }: GuarantorEligibility,
  restrictions: readonly string[],
): string {
  if (eligible) return 'Yes';
  const own = reasons.filter((reason) => !restrictions.includes(reason));
  return own.length === 0
    ? 'No, because of the limits above.'
    : `No. ${own
        .map((reason) =>
          reason === 'NOT_INDIVIDUAL'
            ? 'Only a person can guarantee a loan.'
            : `${humanizeEnum(reason)}.`,
        )
        .join(' ')}`;
}

export const signingText = ({
  required,
  counted,
}: NonNullable<MemberStanding['mandate']>): string =>
  required === null ? 'No signing rule' : `${String(counted)} can sign, ${String(required)} needed`;

const OUTCOMES: Readonly<Record<string, string>> = {
  CONFIRMED: 'Nothing had changed',
  UPDATED: 'Details changed since the last review',
};

/** What a finished review found. */
export const outcomeLabel = (outcome: string | null): string =>
  outcome === null ? '—' : (OUTCOMES[outcome] ?? humanizeEnum(outcome));
