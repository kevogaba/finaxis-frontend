import { withViews } from '@/auth/permission-views';
import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { proposalActs, type ProposalActs } from '@/modules/payments/proposal-acts';
import type { DepositAccount } from '../accounts/deposit-account-contract';
import { accountPath } from '../accounts/deposit-account-rules';
import { familyInfo, type DepositFamily } from '../families';
import type { DepositRequest, HoldKind, HoldStatus, RequestKind } from './deposit-request-contract';

export const requestPath = (family: DepositFamily, requestId: string) =>
  `/deposits/requests/${familyInfo(family).slug}/${requestId}`;
export const holdsPath = (family: DepositFamily, accountId: string) =>
  `${accountPath(family, accountId)}/holds`;
export const newHoldPath = (family: DepositFamily, accountId: string) =>
  `${holdsPath(family, accountId)}/new`;

interface KindWords {
  /** What is asked, as a heading and a row. */
  label: string;
  /** The question before it is asked, and what the person is told then. */
  ask: string;
  effect: string;
  /** What approving it does now. */
  approving: string;
  done: string;
}

export const REQUEST_WORDS: Record<RequestKind, KindWords> = {
  FREEZE: {
    label: 'Freeze the account',
    ask: 'Freeze this account?',
    effect: 'Money can still come in, and none can go out.',
    approving: 'The account is frozen at once: money can still come in, and none can go out.',
    done: 'Account frozen',
  },
  UNFREEZE: {
    label: 'Unfreeze the account',
    ask: 'Unfreeze this account?',
    effect: 'The member can use the account again as before.',
    approving: 'The account opens at once, and the member can use it again as before.',
    done: 'Account unfrozen',
  },
  REACTIVATE: {
    label: 'Bring back into use',
    ask: 'Bring this account back into use?',
    effect:
      'Ask for this when the member came back in person. They must be an active member, with identity documents that are in date.',
    approving: 'The account opens at once. Today counts as the last day the member used it.',
    done: 'Account back in use',
  },
  PLACE_HOLD: {
    label: 'Place a legal hold',
    ask: 'Place a legal hold?',
    effect:
      'The amount in the court order is kept in the account until the hold is lifted. If the account holds less, all of it is kept.',
    approving: 'The amount is kept in the account from now on, until the hold is lifted.',
    done: 'Legal hold placed',
  },
  RELEASE_HOLD: {
    label: 'Lift a legal hold',
    ask: 'Lift this legal hold?',
    effect: 'The money it keeps in the account is free again.',
    approving: 'The money it keeps in the account is free again at once.',
    done: 'Legal hold lifted',
  },
  END_TERM: {
    label: 'End the deposit early',
    ask: 'End this deposit early?',
    effect: 'The member loses part of the interest, never the money they put in.',
    approving:
      'The deposit ends at once. The member keeps the money they put in and part of the interest.',
    done: 'Deposit ended',
  },
};

export const HOLD_LABELS: Record<HoldKind, string> = {
  LOAN_COLLATERAL: 'Pledged for their own loan',
  GUARANTEE_LIEN: 'Pledged as a guarantor',
  UNCLEARED: 'Money not cleared yet',
  LEGAL: 'Legal hold',
};
export const HOLD_STATUS: Record<HoldStatus, { label: string; tone: StatusTone }> = {
  ACTIVE: { label: 'In force', tone: 'warning' },
  RELEASED: { label: 'Lifted', tone: 'default' },
  OFFSET: { label: 'Used to pay the loan', tone: 'default' },
};

const isHoldKind = (kind: RequestKind) => kind === 'PLACE_HOLD' || kind === 'RELEASE_HOLD';
/** The institution's second-person setting for a request of this kind. */
export const requestSwitch = (kind: RequestKind): 'deposit_holds' | 'deposit_accounts' =>
  isHoldKind(kind) ? 'deposit_holds' : 'deposit_accounts';

/** What can be asked from an account's own menu as it is now. A hold is lifted from its row, and a
 * deposit is ended early on a page that says what it costs. */
export function askableKinds({ status }: Pick<DepositAccount, 'status'>): RequestKind[] {
  switch (status) {
    case 'OPEN':
      return ['PLACE_HOLD', 'FREEZE'];
    case 'DORMANT':
      return ['REACTIVATE', 'PLACE_HOLD', 'FREEZE'];
    case 'FROZEN':
      return ['UNFREEZE', 'PLACE_HOLD'];
    case 'CLOSED':
      return [];
  }
}

interface Caller {
  holder: PermissionHolder;
  userId: string;
  selectedBranchId: string | null;
}

/** Ending a deposit pays its interest, and the ledger posts only into the selected branch. */
const posts = (kind: RequestKind) => kind === 'END_TERM';

/** What this person can do to a request, and what they need to know about it. */
export function requestActs(
  family: DepositFamily,
  request: Pick<DepositRequest, 'status' | 'kind' | 'askedBy' | 'branchId'>,
  { holder, userId, selectedBranchId }: Caller,
  secondPerson: SwitchState,
  branchName: string,
  /** The account closed as unclaimed: bringing it back pays the money back into it. */
  accountClosed = false,
): ProposalActs {
  if (request.status !== 'PENDING') return { acts: [] };
  const { accountApprove, accountMaintain } = familyInfo(family);
  const at = (code: string) =>
    withViews([code]).every((each) => canActAtBranch(holder, each, request.branchId));
  const found = proposalActs({
    proposedBy: request.askedBy,
    callerId: userId,
    decides: at(accountApprove),
    proposes: at(accountMaintain),
    secondPerson,
    subject: 'this',
  });
  if (
    !(posts(request.kind) || (request.kind === 'REACTIVATE' && accountClosed)) ||
    request.branchId === selectedBranchId ||
    !found.acts.includes('approve')
  ) {
    return found;
  }
  return {
    acts: found.acts.filter((act) => act !== 'approve'),
    note: `Select ${branchName} to approve this: the ${accountClosed ? 'money' : 'interest'} is paid from that branch's books.`,
  };
}
