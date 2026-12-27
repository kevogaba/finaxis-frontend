import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { SUSPENSE_APPROVE, SUSPENSE_RESOLVE } from '../payments-permissions';
import { proposalActs, type ProposalActs } from '../proposal-acts';
import type { Claim, ClaimKind, Item, ItemStatus } from './unidentified-contract';

export const UNIDENTIFIED_PATH = '/payments/unidentified';
export const itemPath = (itemId: string) => `${UNIDENTIFIED_PATH}/${itemId}`;

export const SCOPED_ITEMS_NOTE = 'Only money received at branches you can view is shown.';

export const ITEM_LABELS: Record<ItemStatus, string> = {
  OPEN: 'Waiting',
  IDENTIFIED: 'Owner found',
  REFUNDED: 'Sent back',
  REVERSED: 'Undone',
};
export const ITEM_TONES: Record<ItemStatus, StatusTone> = {
  OPEN: 'warning',
  IDENTIFIED: 'success',
  REFUNDED: 'default',
  REVERSED: 'default',
};

/** What somebody says the money is. */
export const KIND_LABELS: Record<ClaimKind, string> = {
  IDENTIFY: 'A member’s money',
  EMPLOYER: 'An employer’s payment for its staff',
  REFUND: 'The bank sent it back',
};
export const KIND_HELP: Record<ClaimKind, string> = {
  IDENTIFY: 'It pays what the member owes, in the order of the by-laws. The rest is held for them.',
  EMPLOYER: 'It waits for the employer’s list of who it is for.',
  REFUND: 'Only once the bank or provider has done so. Nothing is sent from here.',
};

export const CLAIM_LABELS: Record<Claim['status'], string> = {
  PENDING: 'To decide',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};

/** Whether the holder may say what money at this branch is. */
export const saysWhose = (holder: PermissionHolder, branchId: string): boolean =>
  canActAtBranch(holder, SUSPENSE_RESOLVE, branchId);

/** What this person can do about the claim that waits, all of it checked at the money's branch. */
export const claimActs = (
  { requestedBy }: Pick<Claim, 'requestedBy'>,
  { branchId }: Pick<Item, 'branchId'>,
  {
    userId,
    holder,
    secondPerson,
  }: { userId: string; holder: PermissionHolder; secondPerson: SwitchState },
): ProposalActs =>
  proposalActs({
    ...{ proposedBy: requestedBy, callerId: userId, secondPerson },
    decides: canActAtBranch(holder, SUSPENSE_APPROVE, branchId),
    proposes: saysWhose(holder, branchId),
    subject: 'this answer',
  });
