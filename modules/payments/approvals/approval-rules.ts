import { approvalKinds, type ApprovalKind } from '@/lib/approval-kinds';
import { accountPath } from '../accounts/settlement-account-rules';
import { remittancePath } from '../check-off/remittance-rules';
import { movementPath } from '../movements/movement-rules';
import { paymentFilePath } from '../payment-files/payment-file-rules';
import {
  CASH_TRANSFER_APPROVE,
  CHECKOFF_APPROVE,
  MEMBER_PAYOUT_ACCOUNT_APPROVE,
  PAYOUT_APPROVE,
  RECEIPT_APPROVE_REVERSAL,
  SETTLEMENT_ACCOUNT_APPROVE,
  SUSPENSE_APPROVE,
  TELLER_TRANSACTION_APPROVE,
  TILL_SESSION_SUPERVISE,
} from '../payments-permissions';
import { payoutAccountPath } from '../payout-accounts/payout-account-rules';
import { payoutPath } from '../payouts/payout-rules';
import { receiptPath } from '../receipts/receipt-rules';
import { tellerApprovalPath } from '../teller-approvals/teller-approval-rules';
import { formatCash, tillPath } from '../tills/till-rules';
import { transferPath } from '../transfers/transfer-rules';
import { itemPath } from '../unidentified/unidentified-rules';
import type { PaymentApproval } from './approval-contract';

export const PAYMENT_APPROVALS_PATH = '/payments/approvals';

type Waiting = Pick<PaymentApproval, 'recordId' | 'parentId' | 'memberId'>;

/** The kinds the platform lists (`PaymentApprovalType`), in the order the filter shows them. */
export const PAYMENT_APPROVAL_KINDS = {
  TELLER_APPROVAL: {
    label: 'Cash above a teller’s limit',
    code: TELLER_TRANSACTION_APPROVE,
    href: ({ recordId }) => tellerApprovalPath(recordId),
  },
  TILL_VARIANCE: {
    label: 'Till difference',
    code: TILL_SESSION_SUPERVISE,
    // The till's page decides its newest count, and a till opens no new day before that.
    href: ({ parentId }) => parentId && tillPath(parentId),
  },
  CASH_TRANSFER: {
    label: 'Cash between tills',
    code: CASH_TRANSFER_APPROVE,
    href: ({ recordId }) => transferPath(recordId),
  },
  TREASURY_TRANSFER: {
    label: 'To or from the bank',
    code: CASH_TRANSFER_APPROVE,
    href: ({ recordId }) => movementPath(recordId),
  },
  RECEIPT_REVERSAL: {
    label: 'Undo a receipt',
    code: RECEIPT_APPROVE_REVERSAL,
    href: ({ parentId }) => parentId && receiptPath(parentId),
  },
  SUSPENSE_RESOLUTION: {
    label: 'Whose money it is',
    code: SUSPENSE_APPROVE,
    href: ({ parentId }) => parentId && itemPath(parentId),
  },
  PAYOUT: {
    label: 'Payout in cash or by cheque',
    code: PAYOUT_APPROVE,
    href: ({ recordId }) => payoutPath(recordId),
  },
  PAYOUT_BATCH: {
    label: 'Payment file',
    code: PAYOUT_APPROVE,
    tenantWide: true,
    href: ({ recordId }) => paymentFilePath(recordId),
  },
  CHECKOFF_REMITTANCE: {
    label: 'Who is unpaid',
    code: CHECKOFF_APPROVE,
    tenantWide: true,
    href: ({ recordId, parentId }) => parentId && remittancePath(parentId, recordId),
  },
  MEMBER_PAYOUT_ACCOUNT: {
    label: 'Where a member is paid',
    code: MEMBER_PAYOUT_ACCOUNT_APPROVE,
    href: ({ recordId, memberId }) => memberId && payoutAccountPath(memberId, recordId),
  },
  SETTLEMENT_ACCOUNT: {
    label: 'Bank account or float',
    code: SETTLEMENT_ACCOUNT_APPROVE,
    tenantWide: true,
    href: ({ recordId }) => accountPath(recordId),
  },
} as const satisfies Record<string, ApprovalKind<Waiting>>;

export type PaymentApprovalKindId = keyof typeof PAYMENT_APPROVAL_KINDS;

const kinds = approvalKinds<PaymentApprovalKindId, Waiting>(PAYMENT_APPROVAL_KINDS);
export const {
  decidable: decidableKinds,
  branches: decidableBranches,
  describe: describePaymentApproval,
} = kinds;

/** The money it is about: how much a till was over or short by, without a sign. */
export function approvalAmount({
  type,
  amount,
  currencyCode,
}: Pick<PaymentApproval, 'type' | 'amount' | 'currencyCode'>): string {
  if (amount === null || currencyCode === null) return '';
  const short = amount.startsWith('-');
  const cash = formatCash(short ? amount.slice(1) : amount, currencyCode);
  return type === 'TILL_VARIANCE' ? `${cash} ${short ? 'short' : 'over'}` : cash;
}
