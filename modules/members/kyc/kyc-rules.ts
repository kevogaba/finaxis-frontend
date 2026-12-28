import { can, canAllAtBranch, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { humanizeEnum } from '@/components/data-display/status-chip';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import type { UpkeepReadiness } from '../applications/readiness-contract';
import { inTheWay } from '../applications/readiness-rules';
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
  secondPerson: SwitchState,
): KycAct[] {
  if (userId === undefined) return [];
  const holds = (code: string) => canAllAtBranch(holder, withViews([code]), homeBranchId);
  if (review.status === 'DUE') return holds(MEMBER_CAPTURE) ? ['submit'] : [];
  if (review.status !== 'PENDING_APPROVAL') return [];
  const own = review.submittedBy === userId;
  return [
    ...((!own || secondPerson !== 'on') && holds(MEMBER_CHANGE_APPROVE)
      ? (['approve', 'return'] as const)
      : []),
    ...(own && holds(MEMBER_CAPTURE) ? (['withdraw'] as const) : []),
  ];
}

/** Whether a review is still to be done. */
export const isOpenReview = ({ status }: Pick<KycReview, 'status'>): boolean =>
  status === 'DUE' || status === 'PENDING_APPROVAL';

const codeOf = (act: KycAct) =>
  act === 'approve' || act === 'return' ? MEMBER_CHANGE_APPROVE : MEMBER_CAPTURE;

/** What keeps a review from being submitted or approved, or `null` for nothing. A number that isn't
 * verified stops the approval alone. */
export const reviewBlock = (
  { requirements, blockedBy }: UpkeepReadiness,
  act: KycAct,
): string | null =>
  inTheWay({
    requirements,
    blockedBy: blockedBy.filter(
      (code) => act !== 'submit' || code !== 'member.identifier_not_verified',
    ),
  });

/**
 * What this person can do to a member's review now. Who submitted it takes it back, and somebody
 * else decides unless the society turned that off: `secondPerson` is that switch, and where it can't
 * be read the platform's refusal explains.
 */
export function kycActs(
  review: Review,
  member: Reviewed,
  userId: string | undefined,
  holder: PermissionHolder,
  secondPerson: SwitchState = 'on',
  /** What the review still needs, or `null` where that can't be read. */
  readiness: UpkeepReadiness | null = null,
): KycAct[] {
  const judged = member.pendingChangeId === null && REVIEWABLE.includes(member.status);
  const lacks = (act: KycAct) =>
    readiness !== null && JUDGED.includes(act) && reviewBlock(readiness, act) !== null;
  return possibleActs(review, member, userId, holder, secondPerson).filter(
    (act) => can(holder, codeOf(act)) && (judged || !JUDGED.includes(act)) && !lacks(act),
  );
}

/** What stands between this person and the review, where they could act on it. */
export function kycNote(
  review: Review,
  member: Reviewed,
  userId: string | undefined,
  holder: PermissionHolder,
  secondPerson: SwitchState = 'on',
): string | undefined {
  const possible = possibleActs(review, member, userId, holder, secondPerson);
  if (possible.length === 0) return undefined;
  if (!possible.some((act) => can(holder, codeOf(act)))) {
    return 'To act on this review, choose the member’s branch at the top of the page.';
  }
  if (member.pendingChangeId !== null) {
    return 'A change to this member is waiting for a second person. The review goes on once it is decided. See it under Changes.';
  }
  return possible.includes('withdraw') && !possible.includes('approve')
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
  SHARE_BUILDUP_OVERDUE: 'They have paid less for their shares than is due by now.',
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
