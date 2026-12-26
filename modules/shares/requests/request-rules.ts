import {
  canActAtBranch,
  canAllAtBranch,
  canAllTenantWide,
  type PermissionHolder,
} from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import {
  isMaker,
  makerGate,
  type SwitchState,
} from '@/modules/administration/approvals/maker-checker';
import { compareAmounts, subtractAmounts, sumAmounts } from '@/lib/accounting/money';
import type { ShareAccount } from '../accounts/share-account-contract';
import { shareAccountPath } from '../accounts/share-account-rules';
import { formatShareAmount } from '../products/share-product-rules';
import {
  SHARE_MOVEMENT_REVERSE,
  SHARE_OFFSET_APPROVE,
  SHARE_OFFSET_REQUEST,
  SHARE_TRANSFER_APPROVE,
  SHARE_TRANSFER_REQUEST,
} from '../shares-permissions';
import type { RequestStatus, ShareOffset, ShareRequest } from './request-contract';

export const REQUESTS_PATH = '/shares/requests';
export const REVERSALS_PATH = `${REQUESTS_PATH}/reversals`;
export const OFFSETS_PATH = `${REQUESTS_PATH}/offsets`;
export const transferPath = (id: string) => `${REQUESTS_PATH}/transfers/${id}`;
export const reversalPath = (id: string) => `${REVERSALS_PATH}/${id}`;
export const offsetPath = (id: string) => `${OFFSETS_PATH}/${id}`;
/** Asking for a transfer out of an account; the member who receives is named by id once found. */
export const askTransferPath = (accountId: string) => `${shareAccountPath(accountId)}/transfer`;

export const SCOPED_REQUESTS_NOTE =
  'Only requests about accounts of branches you can view are shown.';

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  PENDING: 'To decide',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};

export const OFFSET_KIND_LABELS: Record<ShareOffset['kind'], string> = {
  DEFAULT_SEIZURE: 'The member did not pay the loan',
  EXIT_NETTING: 'The member is leaving and still owes',
};

export type RequestAct = 'approve' | 'reject' | 'withdraw';

export interface RequestActs {
  acts: RequestAct[];
  note?: string;
}

interface Caller {
  userId: string;
  holder: PermissionHolder;
  /** The branch the session has selected, `null` for All branches. */
  selectedBranchId: string | null;
  /** The account's branch, as the reader knows it. */
  branchName: string;
}

const SOMEONE_ELSE = 'You asked for this, so someone else must approve it.';
const SELF_APPROVAL =
  'You asked for this. Your institution lets you approve it yourself, and records it as a high-severity event.';

/**
 * What this person can do to a request now, and why they can't do more. Whoever asked withdraws and
 * never rejects; they approve only while the second person is switched off. An approval posts, and
 * the ledger posts only into the branch the session has selected.
 */
function decide(
  request: Pick<ShareRequest, 'status' | 'askedBy' | 'branchId'>,
  { userId, holder, selectedBranchId, branchName }: Caller,
  /** `null` where it can't be approved here, with what to say then. */
  approval: { code: string; allowed: boolean; refused?: string; secondPerson: SwitchState } | null,
  codes: { reject: string; withdraw: string },
): RequestActs {
  if (request.status !== 'PENDING') return { acts: [] };
  const holds = (code: string) => canActAtBranch(holder, code, request.branchId);
  const own = isMaker([request.askedBy], userId);
  const others: RequestAct[] = own
    ? holds(codes.withdraw)
      ? ['withdraw']
      : []
    : holds(codes.reject)
      ? ['reject']
      : [];
  if (approval === null) return { acts: others };
  const holdsApproval = canAllAtBranch(holder, withViews([approval.code]), request.branchId);
  const gate = makerGate({
    makerIds: [request.askedBy],
    callerId: userId,
    switchState: approval.secondPerson,
  });
  if (gate === 'blocked') {
    return { acts: others, note: SOMEONE_ELSE };
  }
  if (!holdsApproval) return { acts: others };
  if (selectedBranchId !== request.branchId) {
    return { acts: others, note: `Select ${branchName} to approve this request.` };
  }
  if (!approval.allowed) return { acts: others, note: approval.refused };
  return {
    acts: ['approve', ...others],
    ...(gate === 'allowed-self-approval' ? { note: SELF_APPROVAL } : {}),
  };
}

function receiverGate(
  transfer: Pick<ShareRequest, 'branchId'>,
  { holder }: Caller,
  { branchId, memberStatus }: { branchId?: string; memberStatus?: string },
): { allowed: boolean; refused?: string } {
  if (memberStatus !== undefined && isApplicant(memberStatus)) {
    return {
      allowed: false,
      refused: 'The person receiving has to be admitted as a member before this is approved.',
    };
  }
  const sameBranch = branchId === undefined || branchId === transfer.branchId;
  return {
    allowed: sameBranch || canAllTenantWide(holder, withViews(['journal.post_inter_branch'])),
    refused:
      'The shares move between two branches, so approving also needs the permission to post between branches.',
  };
}

export const transferActs = (
  transfer: Pick<ShareRequest, 'status' | 'askedBy' | 'branchId'>,
  caller: Caller,
  secondPerson: SwitchState,
  /** Where the receiver's shares are kept and their status, `undefined` where that isn't known. */
  receiver: { branchId?: string; memberStatus?: string },
): RequestActs =>
  decide(
    transfer,
    caller,
    {
      code: SHARE_TRANSFER_APPROVE,
      ...receiverGate(transfer, caller, receiver),
      secondPerson,
    },
    { reject: SHARE_TRANSFER_APPROVE, withdraw: SHARE_TRANSFER_REQUEST },
  );

export const reversalActs = (
  reversal: Pick<ShareRequest, 'status' | 'askedBy' | 'branchId'>,
  caller: Caller,
  secondPerson: SwitchState,
  /** Who recorded the payment, whom the ledger never lets reverse it. */
  recordedBy: string | null,
): RequestActs =>
  decide(
    reversal,
    caller,
    {
      code: SHARE_MOVEMENT_REVERSE,
      allowed:
        !isMaker([recordedBy], caller.userId) &&
        canAllTenantWide(caller.holder, withViews(['journal.reverse'])),
      refused: isMaker([recordedBy], caller.userId)
        ? 'You recorded this payment, so someone else must reverse it.'
        : 'Approving also needs the permission to reverse journals.',
      secondPerson,
    },
    { reject: SHARE_MOVEMENT_REVERSE, withdraw: SHARE_MOVEMENT_REVERSE },
  );

/** Shares pay a loan together with the loan, so the module that lends approves it, never this page. */
export const offsetActs = (
  offset: Pick<ShareRequest, 'status' | 'askedBy' | 'branchId'>,
  caller: Caller,
): RequestActs => ({
  ...decide(offset, caller, null, {
    reject: SHARE_OFFSET_APPROVE,
    withdraw: SHARE_OFFSET_REQUEST,
  }),
  ...(offset.status === 'PENDING'
    ? {
        note: 'This is approved where the loan is, together with the loan. Here it can only be read, rejected or withdrawn.',
      }
    : {}),
});

/** Whether this person can ask to transfer shares out of the account: nothing is posted yet. */
export const asksTransfers = (
  holder: PermissionHolder,
  account: Pick<ShareAccount, 'status' | 'branchId' | 'paidAmount'>,
): boolean =>
  account.status === 'OPEN' &&
  compareAmounts(account.paidAmount, '0') > 0 &&
  canActAtBranch(holder, SHARE_TRANSFER_REQUEST, account.branchId);

/** Both holdings once the amount has moved. */
export const afterTransfer = (
  from: string,
  to: string,
  amount: string,
  currencyCode: string,
): { from: string; to: string } => ({
  from: formatShareAmount(subtractAmounts(from, amount), currencyCode),
  to: formatShareAmount(sumAmounts([to, amount]), currencyCode),
});

/** `TransferParties`: who may receive when it is asked for. An applicant is admitted first. */
const RECEIVERS: ReadonlySet<string> = new Set([
  'ACTIVE',
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
]);
export const receivesShares = (memberStatus: string): boolean => RECEIVERS.has(memberStatus);
/** Not a member yet, so the transfer waits for their admission. */
export const isApplicant = (memberStatus: string): boolean =>
  memberStatus !== 'ACTIVE' && receivesShares(memberStatus);
