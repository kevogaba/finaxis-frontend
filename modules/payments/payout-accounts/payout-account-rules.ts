import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import {
  MEMBER_PAYOUT_ACCOUNT_APPROVE,
  MEMBER_PAYOUT_ACCOUNT_PROPOSE,
  viewsPayouts,
} from '../payments-permissions';
import { proposalActs, type ProposalAct } from '../proposal-acts';
import type {
  PayoutAccount,
  PayoutAccountChannel,
  PayoutAccountStatus,
} from './payout-account-contract';

/** The proposals and accounts of every member. */
export const PAYOUT_ACCOUNTS_PATH = '/payments/payout-accounts';
export const payoutAccountPath = (memberId: string, accountId: string) =>
  `/members/${memberId}/payout-accounts/${accountId}`;
export const newPayoutAccountPath = (memberId: string) =>
  `/members/${memberId}/payout-accounts/new`;
export const payoutAccountsApi = (memberId: string) =>
  `/api/v1/members/${memberId}/payout-accounts`;

export const CHANNEL_NAMES: Record<PayoutAccountChannel, string> = {
  BANK: 'Bank account',
  MOBILE_MONEY: 'Mobile money',
};

export const PAYOUT_ACCOUNT_LABELS: Record<PayoutAccountStatus, string> = {
  PENDING: 'To decide',
  APPROVED: 'In use',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
  ENDED: 'No longer used',
};
export const PAYOUT_ACCOUNT_TONES: Record<PayoutAccountStatus, StatusTone> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'error',
  WITHDRAWN: 'default',
  ENDED: 'default',
};

/** "ending 4567", from what the platform leaves of the number. */
export const endingOf = (masked: string): string => `ending ${masked.replace(/^\*+/, '')}`;

export const accountTitle = ({
  channel,
  accountMasked,
}: Pick<PayoutAccount, 'channel' | 'accountMasked'>): string =>
  `${CHANNEL_NAMES[channel]} ${endingOf(accountMasked)}`;

interface Payee {
  status: string;
  admittedOn: string | null;
  homeBranchId: string;
}

/** Whether the reader may say where a member is paid: one who was admitted and hasn't left. */
export const proposesPayoutAccount = (member: Payee, holder: PermissionHolder): boolean =>
  member.admittedOn !== null &&
  member.status !== 'EXITED' &&
  viewsPayouts(holder) &&
  canActAtBranch(holder, MEMBER_PAYOUT_ACCOUNT_PROPOSE, member.homeBranchId);

export type PayoutAccountAct = ProposalAct | 'end';

/** What this person can do to an account now, and why the next step isn't theirs. */
export function payoutAccountActs(
  account: Pick<PayoutAccount, 'status' | 'proposedBy'>,
  callerId: string,
  holder: PermissionHolder,
  homeBranchId: string,
  secondPerson: SwitchState,
): { acts: PayoutAccountAct[]; note?: string } {
  const decides = canActAtBranch(holder, MEMBER_PAYOUT_ACCOUNT_APPROVE, homeBranchId);
  if (account.status === 'APPROVED') return { acts: decides ? ['end'] : [] };
  if (account.status !== 'PENDING') return { acts: [] };
  return proposalActs({
    proposedBy: account.proposedBy,
    callerId,
    decides,
    proposes: canActAtBranch(holder, MEMBER_PAYOUT_ACCOUNT_PROPOSE, homeBranchId),
    secondPerson,
    subject: 'this account',
  });
}
