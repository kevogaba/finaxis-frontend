import { withViews } from '@/auth/permission-views';
import { canAllAtBranch, canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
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

interface PaymentApprovalKind {
  label: string;
  /** What decides it, with its views. */
  code: string;
  /** Decided only by who holds the code in the whole institution. */
  tenantWide?: true;
  /** The page it is decided on. */
  href: (approval: Waiting) => string | null;
}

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
} as const satisfies Record<string, PaymentApprovalKind>;

export type PaymentApprovalKindId = keyof typeof PAYMENT_APPROVAL_KINDS;

const KIND_IDS = Object.keys(PAYMENT_APPROVAL_KINDS) as PaymentApprovalKindId[];

/** Where the holder may decide what `code` decides: the branches where every code is held. */
function decidesAt(holder: PermissionHolder, code: string): 'all' | string[] {
  const codes = withViews([code]);
  if (canAllTenantWide(holder, codes)) return 'all';
  const granted = new Set(codes.flatMap((each) => holder.branchPermissions?.[each] ?? []));
  return [...granted].filter((branchId) => canAllAtBranch(holder, codes, branchId));
}

/** The kinds the holder may decide somewhere, as the platform lists them. */
export const decidableKinds = (holder: PermissionHolder): PaymentApprovalKindId[] =>
  KIND_IDS.filter((id) => {
    const kind: PaymentApprovalKind = PAYMENT_APPROVAL_KINDS[id];
    const where = decidesAt(holder, kind.code);
    return where === 'all' || (kind.tenantWide !== true && where.length > 0);
  });

/** The branches the list can hold for this holder: every one, or those their grants name. */
export function decidableBranches(holder: PermissionHolder): 'all' | string[] {
  const branches = new Set<string>();
  for (const id of decidableKinds(holder)) {
    const where = decidesAt(holder, PAYMENT_APPROVAL_KINDS[id].code);
    if (where === 'all') return 'all';
    for (const branchId of where) branches.add(branchId);
  }
  return [...branches];
}

/** What a request is and where it is decided. A kind this version doesn't know has no page yet. */
export function describePaymentApproval(approval: Pick<PaymentApproval, 'type'> & Waiting): {
  kind: string;
  href: string | null;
} {
  const id = KIND_IDS.find((known) => known === approval.type);
  if (id === undefined) return { kind: 'Other', href: null };
  const kind: PaymentApprovalKind = PAYMENT_APPROVAL_KINDS[id];
  return { kind: kind.label, href: kind.href(approval) };
}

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

const UNITS = [
  { minutes: 24 * 60, one: 'day', many: 'days' },
  { minutes: 60, one: 'hour', many: 'hours' },
  { minutes: 1, one: 'minute', many: 'minutes' },
] as const;

/** How long somebody has waited, in the largest unit that fits. */
export function waitedFor(since: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(since).getTime()) / 60_000);
  const unit = UNITS.find((each) => minutes >= each.minutes);
  if (unit === undefined) return 'Just now';
  const count = Math.floor(minutes / unit.minutes);
  return `${String(count)} ${count === 1 ? unit.one : unit.many}`;
}
