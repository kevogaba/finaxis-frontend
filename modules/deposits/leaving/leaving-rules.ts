import { withViews } from '@/auth/permission-views';
import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import { parsePaging } from '@/lib/api/paging';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import type { MemberExit } from '@/modules/members/exits/exit-contract';
import { proposalActs, type ProposalActs } from '@/modules/payments/proposal-acts';
import { memberDepositsPath } from '../accounts/deposit-account-rules';
import { accountFamilies } from '../deposits-permissions';
import { familyInfo, type DepositFamily } from '../families';
import { LEAVING_RATES_PATH, viewsInterest } from '../interest/interest-rules';
import {
  OFFSET_STATUSES,
  REFUND_STATUSES,
  type DepositOffset,
  type OffsetStatus,
  type Refund,
  type RefundStatus,
} from './leaving-contract';

export const REFUNDS_PATH = '/deposits/refunds';
export const OFFSETS_PATH = `${REFUNDS_PATH}/offsets`;
export const offsetPath = (family: DepositFamily, offsetId: string) =>
  `${OFFSETS_PATH}/${familyInfo(family).slug}/${offsetId}`;

export const REFUND_LABELS: Record<RefundStatus, string> = { SENT: 'Sent', OWED: 'Still owed' };
export const REFUND_TONES: Record<RefundStatus, StatusTone> = { SENT: 'success', OWED: 'error' };
export const OFFSET_LABELS: Record<OffsetStatus, string> = {
  PENDING: 'Waiting',
  APPROVED: 'Paid from deposits',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Taken back',
};
export const scopedNote = (things: 'refunds' | 'requests') =>
  `Only ${things} of branches you can view are shown.`;

const PAGE_SIZE = 20;

/** URL to validated query. The two families are never read together, so one is always chosen: the first
 * the reader may see. `null` for a reader of neither. */
export function parseLeavingQuery(params: URLSearchParams, holder: PermissionHolder) {
  const families = accountFamilies(holder);
  const asked = families.find((family) => familyInfo(family).slug === params.get('family'));
  const family = asked ?? families[0];
  if (family === undefined) return null;
  const status = params.get('status');
  return {
    families,
    family,
    refundStatus: REFUND_STATUSES.find((value) => value === status),
    offsetStatus: OFFSET_STATUSES.find((value) => value === status),
    ...parsePaging(params, PAGE_SIZE),
  };
}

/** Whether this person can send a refund again: it posts, so its branch has to be selected. */
export function payAgain(
  family: DepositFamily,
  { status, branchId }: Pick<Refund, 'status' | 'branchId'>,
  holder: PermissionHolder,
  selectedBranchId: string | null,
): 'now' | 'other-branch' | null {
  if (status !== 'OWED') return null;
  const may = withViews([familyInfo(family).accountApprove]).every((code) =>
    canActAtBranch(holder, code, branchId),
  );
  if (!may) return null;
  return branchId === selectedBranchId ? 'now' : 'other-branch';
}

/** What this person can do to a request that waits. `approval` is what the loan says of it: approving
 * pays the loan too, so it takes the loan's permission and its branch, which need not be the branch of
 * the account. Rejecting and taking back ask only for the account's. */
export function offsetActs(
  family: DepositFamily,
  offset: Pick<DepositOffset, 'status' | 'askedBy' | 'branchId'>,
  holder: PermissionHolder,
  userId: string,
  approval: { allowed: boolean; refused?: string; secondPerson: SwitchState },
): ProposalActs {
  if (offset.status !== 'PENDING') return { acts: [] };
  const may = withViews([familyInfo(family).offsetManage]).every((code) =>
    canActAtBranch(holder, code, offset.branchId),
  );
  const found = proposalActs({
    proposedBy: offset.askedBy,
    callerId: userId,
    ...{
      decides: may || approval.allowed,
      proposes: may,
      secondPerson: approval.secondPerson,
      subject: 'this',
    },
  });
  if (!found.acts.includes('approve')) return found;
  if (!approval.allowed) {
    return { acts: found.acts.filter((act) => act !== 'approve'), note: approval.refused };
  }
  return may ? found : { ...found, acts: found.acts.filter((act) => act !== 'reject') };
}

/** What completing a member's exit does with their deposits and savings. */
export const DEPOSITS_AT_EXIT =
  'Completing it adds the interest due to the member’s deposits and savings, sends what they hold to the member, or to each nominee of one who died, and closes the accounts.';

const INTEREST_REASONS = ['deposit_interest_rate_missing'];

/** Where what an exit waits for is settled, for a reader who can open it. */
export function settleLinks(
  { memberId, clearance }: Pick<MemberExit, 'memberId' | 'clearance'>,
  holder: PermissionHolder,
): { href: string; label: string }[] {
  const reasons = clearance.flatMap((one) => (one.product === 'deposits' ? one.reasons : []));
  if (reasons.length === 0 || accountFamilies(holder).length === 0) return [];
  return [
    { href: memberDepositsPath(memberId), label: 'Open the member’s deposits' },
    ...(reasons.includes('deposit_offset_pending')
      ? [{ href: OFFSETS_PATH, label: 'Open the loan offsets' }]
      : []),
    ...(reasons.some((reason) => INTEREST_REASONS.includes(reason)) && viewsInterest(holder)
      ? [{ href: LEAVING_RATES_PATH, label: 'Open the rates for people who leave' }]
      : []),
  ];
}
