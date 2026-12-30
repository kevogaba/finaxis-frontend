import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import { canReverseJournals } from '@/modules/accounting/posted-journals/posted-rules';
import type { SettlementAccount } from '../accounts/settlement-account-contract';
import { PAYOUT_APPROVE, PAYOUT_PREPARE } from '../payments-permissions';
import type { Payout } from '../payouts/payout-contract';
import { payoutPath } from '../payouts/payout-rules';
import { reachesBranches } from '../receipts/receipt-rules';
import type { WrittenCheque, WrittenStatus } from './written-cheque-contract';

export const WRITTEN_CHEQUES_PATH = '/payments/cheques-written';
export const writtenChequePath = (chequeId: string) => `${WRITTEN_CHEQUES_PATH}/${chequeId}`;
export const writeChequePath = (payoutId: string) => `${payoutPath(payoutId)}/cheque`;

export const WRITTEN_STATUS_LABELS: Record<WrittenStatus, string> = {
  ISSUED: 'Not presented yet',
  PRESENTED: 'Paid by the bank',
  CANCELLED: 'Cancelled',
};
export const WRITTEN_TONES: Record<WrittenStatus, StatusTone> = {
  ISSUED: 'info',
  PRESENTED: 'success',
  CANCELLED: 'default',
};

export const SCOPED_WRITTEN_NOTE = 'Only cheques of branches you can view are shown.';

/** Whether this person can write the cheque of a payout now. */
export const writesChequeOf = (
  {
    channel,
    status,
    batchId,
    branchId,
  }: Pick<Payout, 'channel' | 'status' | 'batchId' | 'branchId'>,
  holder: PermissionHolder,
): boolean =>
  channel === 'CHEQUE' &&
  status === 'APPROVED' &&
  batchId === null &&
  canActAtBranch(holder, PAYOUT_PREPARE, branchId);

/** Whether a cheque for a payout of `branchId` can be written on this account by this person. */
export const canWriteOn = (
  account: Pick<SettlementAccount, 'kind' | 'status' | 'currencyCode' | 'branchId'>,
  payout: Pick<Payout, 'currencyCode' | 'branchId'>,
  holder: PermissionHolder,
): boolean =>
  account.kind === 'BANK' &&
  account.status === 'APPROVED' &&
  account.currencyCode === payout.currencyCode &&
  canActAtBranch(holder, PAYOUT_PREPARE, account.branchId) &&
  reachesBranches(holder, account.branchId, [payout.branchId]);

export type WrittenChequeAct = 'present' | 'cancel';

/** What this person can say of a cheque now. The ledger never lets whoever wrote it cancel it: no
 * setting changes that. */
export function writtenChequeActs(
  { status, branchId, recordedBy }: Pick<WrittenCheque, 'status' | 'branchId' | 'recordedBy'>,
  { userId, holder }: { userId: string; holder: PermissionHolder },
): { acts: WrittenChequeAct[]; note?: string } {
  if (status === 'CANCELLED') {
    return { acts: [], note: 'The member is owed the money again.' };
  }
  if (status !== 'ISSUED') return { acts: [] };
  const waits = 'It counts as paid once the bank pays it.';
  const acts: WrittenChequeAct[] = canActAtBranch(holder, PAYOUT_PREPARE, branchId)
    ? ['present']
    : [];
  if (!canActAtBranch(holder, PAYOUT_APPROVE, branchId) || !canReverseJournals(holder)) {
    return { acts, note: waits };
  }
  return recordedBy === userId
    ? { acts, note: `${waits} You wrote this cheque, so only a colleague can cancel it.` }
    : { acts: [...acts, 'cancel'], note: waits };
}
