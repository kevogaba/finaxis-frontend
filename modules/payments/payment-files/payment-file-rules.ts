import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import type { AccountKind } from '../accounts/settlement-account-contract';
import { PAYOUT_APPROVE, PAYOUT_PREPARE } from '../payments-permissions';
import type { PayoutChannel } from '../payouts/payout-contract';
import { proposalActs, type ProposalAct } from '../proposal-acts';
import type { PaymentFile, PaymentFileStatus } from './payment-file-contract';

export const PAYMENT_FILES_PATH = '/payments/payment-files';
export const paymentFilePath = (fileId: string) => `${PAYMENT_FILES_PATH}/${fileId}`;
export const NEW_PAYMENT_FILE_PATH = `${PAYMENT_FILES_PATH}/new`;
/** Where the browser fetches the file itself. */
export const paymentFileDownloadPath = (fileId: string) =>
  `/api/tenant/payment-files/${fileId}/file`;

/** The most payouts one file holds when they are ticked one by one. */
export const TICKED_MAX = 500;

export const PAYMENT_FILE_LABELS: Record<PaymentFileStatus, string> = {
  PENDING: 'To decide',
  APPROVED: 'Approved',
  EXPORTED: 'File made',
  SETTLED: 'Done',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};
export const PAYMENT_FILE_TONES: Record<PaymentFileStatus, StatusTone> = {
  PENDING: 'warning',
  APPROVED: 'info',
  EXPORTED: 'info',
  SETTLED: 'success',
  REJECTED: 'error',
  WITHDRAWN: 'default',
};

export const countOfPayouts = (count: number) =>
  `${new Intl.NumberFormat('en-GB').format(count)} ${count === 1 ? 'payout' : 'payouts'}`;

/** Which payouts an account pays by file; a cheque clearing account pays none. */
export function channelOf(kind: AccountKind): PayoutChannel | null {
  if (kind === 'BANK') return 'BANK';
  return kind === 'MOBILE_MONEY_FLOAT' ? 'MOBILE_MONEY' : null;
}

export const preparesFiles = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews([PAYOUT_PREPARE]));
const decidesFiles = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews([PAYOUT_APPROVE]));

/** Where the payouts of an approved file stand. */
export interface Progress {
  /** Approved, and not booked in the accounts yet. */
  waiting: number;
  /** Booked, and nobody said yet whether they arrived. */
  sent: number;
  paid: number;
  failed: number;
}

export type PaymentFileAct = ProposalAct | 'make' | 'settle';

/** What this person can do to a file now, and where it stands in a sentence. `progress` is `null`
 * where it isn't known. */
export function paymentFileActs(
  { status, proposedBy }: Pick<PaymentFile, 'status' | 'proposedBy'>,
  callerId: string,
  holder: PermissionHolder,
  secondPerson: SwitchState,
  progress: Progress | null,
): { acts: PaymentFileAct[]; note?: string } {
  const prepares = preparesFiles(holder);
  switch (status) {
    case 'PENDING':
      return proposalActs({
        ...{ proposedBy, callerId, secondPerson, subject: 'this file' },
        ...{ decides: decidesFiles(holder), proposes: prepares },
      });
    case 'APPROVED':
      if (progress === null) return { acts: [] };
      if (progress.waiting > 0) {
        return {
          acts: [],
          note: 'Its payouts are being booked in the accounts. The file can be made once all of them are.',
        };
      }
      if (progress.sent === 0) return { acts: [], note: 'Every payout in it failed.' };
      return {
        acts: prepares ? ['make'] : [],
        note: 'Every payout is booked. The file can now be made. It is made once, and never changes.',
      };
    case 'EXPORTED':
      return {
        acts: prepares ? ['settle'] : [],
        note: 'Send the file to the bank or the mobile money service. Then mark the payouts that failed, each on its own page, before you say that the rest were paid. A statement that shows them confirms them too.',
      };
    default:
      return { acts: [] };
  }
}
