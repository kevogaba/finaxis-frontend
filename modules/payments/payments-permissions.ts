import { canAnywhere, canTenantWide, type PermissionHolder } from '@/auth/permissions';

/** The institution's bank accounts and floats, and the layouts of their files. Checked tenant-wide:
 * neither is read at a branch. */
export const SETTLEMENT_ACCOUNT_VIEW = 'settlement_account.view';
export const SETTLEMENT_ACCOUNT_PROPOSE = 'settlement_account.propose';
export const SETTLEMENT_ACCOUNT_APPROVE = 'settlement_account.approve';
export const FILE_PROFILE_MANAGE = 'file_profile.manage';

/** Tills and vaults, their days and the cash between them, all checked at the till's branch. */
export const TILL_VIEW = 'till.view';
export const TILL_MANAGE = 'till.manage';
export const TILL_SESSION_OPERATE = 'till_session.operate';
export const TILL_SESSION_SUPERVISE = 'till_session.supervise';
export const CASH_TRANSFER_REQUEST = 'cash_transfer.request';
export const CASH_TRANSFER_APPROVE = 'cash_transfer.approve';
/** Approving cash above a teller's own limit. The approver's limit must cover it too. */
export const TELLER_TRANSACTION_APPROVE = 'teller_transaction.approve';
/** Cash between tills of two branches needs this where it arrives too. */
export const POST_INTER_BRANCH = 'journal.post_inter_branch';

/** Money received, read at its own branch, and taking or recording it. */
export const RECEIPT_VIEW = 'receipt.view';
export const RECEIPT_RECORD = 'receipt.record';
/** Asking to undo a receipt; and undoing one that somebody else asked about, or saying that a cheque
 * bounced. */
export const RECEIPT_REQUEST_REVERSAL = 'receipt.request_reversal';
export const RECEIPT_APPROVE_REVERSAL = 'receipt.approve_reversal';

/** Saying whose unidentified money is, and approving what somebody else said, both at its branch. */
export const SUSPENSE_RESOLVE = 'suspense.resolve';
export const SUSPENSE_APPROVE = 'suspense.approve';

/** Money on its way to members, read at its own branch. Where a member is paid is read and changed at
 * their home branch, and every member's together only tenant-wide. */
export const PAYOUT_VIEW = 'payout.view';
export const PAYOUT_PREPARE = 'payout.prepare';
export const PAYOUT_APPROVE = 'payout.approve';
export const MEMBER_PAYOUT_ACCOUNT_PROPOSE = 'member_payout_account.propose';
export const MEMBER_PAYOUT_ACCOUNT_APPROVE = 'member_payout_account.approve';

/** The statements of the bank accounts and floats, checked tenant-wide: an account is no branch's own. */
export const STATEMENT_VIEW = 'statement.view';
export const STATEMENT_IMPORT = 'statement.import';
/** Settling what a statement and the books don't agree on, for somebody who had no part in the money. */
export const RECONCILIATION_RESOLVE = 'reconciliation_exception.resolve';
/** Letting a day end without a statement, or with something past its last day. */
export const DAY_END_CARRY_FORWARD = 'day_end.carry_forward';

/** What employers are asked to deduct, and what they paid, checked tenant-wide: an employer's staff
 * belong to every branch. */
export const CHECKOFF_VIEW = 'checkoff.view';
export const CHECKOFF_PREPARE = 'checkoff.prepare';
/** Approving that some of an employer's staff stay unpaid. */
export const CHECKOFF_APPROVE = 'checkoff.approve';

/** What decides a request in Payments, any of which opens Approvals. What employers paid and
 * the society's own accounts are decided only for the whole institution. */
export const PAYMENT_APPROVE_CODES: readonly string[] = [
  TELLER_TRANSACTION_APPROVE,
  TILL_SESSION_SUPERVISE,
  CASH_TRANSFER_APPROVE,
  RECEIPT_APPROVE_REVERSAL,
  SUSPENSE_APPROVE,
  PAYOUT_APPROVE,
  CHECKOFF_APPROVE,
  MEMBER_PAYOUT_ACCOUNT_APPROVE,
  SETTLEMENT_ACCOUNT_APPROVE,
];

/** The Payments codes a grant at one branch opens a page with too. */
export const PAYMENTS_ANY_BRANCH_CODES: readonly string[] = [
  TILL_VIEW,
  TILL_SESSION_OPERATE,
  RECEIPT_VIEW,
  PAYOUT_VIEW,
  TELLER_TRANSACTION_APPROVE,
  TILL_SESSION_SUPERVISE,
  CASH_TRANSFER_APPROVE,
  RECEIPT_APPROVE_REVERSAL,
  SUSPENSE_APPROVE,
  PAYOUT_APPROVE,
  MEMBER_PAYOUT_ACCOUNT_APPROVE,
];

export const viewsTills = (holder: PermissionHolder): boolean => canAnywhere(holder, TILL_VIEW);
/** Whether the holder may have a till of their own. */
export const operatesTills = (holder: PermissionHolder): boolean =>
  viewsTills(holder) && canAnywhere(holder, TILL_SESSION_OPERATE);
export const viewsReceipts = (holder: PermissionHolder): boolean =>
  canAnywhere(holder, RECEIPT_VIEW);
export const viewsPayouts = (holder: PermissionHolder): boolean => canAnywhere(holder, PAYOUT_VIEW);
/** Whether the holder sees where every member is paid. */
export const viewsAllPayoutAccounts = (holder: PermissionHolder): boolean =>
  canTenantWide(holder, PAYOUT_VIEW);
/** A payment file holds payouts of every branch. */
export const viewsPaymentFiles = viewsAllPayoutAccounts;
export const viewsSettlementAccounts = (holder: PermissionHolder): boolean =>
  canTenantWide(holder, SETTLEMENT_ACCOUNT_VIEW);

export const viewsStatements = (holder: PermissionHolder): boolean =>
  canTenantWide(holder, STATEMENT_VIEW);

export const viewsCheckOff = (holder: PermissionHolder): boolean =>
  canTenantWide(holder, CHECKOFF_VIEW);

/** Whether the holder sees the Payments workspace: a read of one of its pages. */
export const holdsPaymentsAccess = (holder: PermissionHolder): boolean =>
  viewsTills(holder) ||
  viewsReceipts(holder) ||
  viewsPayouts(holder) ||
  viewsStatements(holder) ||
  viewsCheckOff(holder) ||
  viewsSettlementAccounts(holder);

/** Where the workspace opens, for a holder `holdsPaymentsAccess` admits: a teller's own till, unless
 * they look after everybody's. */
export const paymentsLanding = (holder: PermissionHolder): string => {
  if (operatesTills(holder) && !canAnywhere(holder, TILL_SESSION_SUPERVISE))
    return '/payments/till';
  if (viewsTills(holder)) return '/payments/tills';
  if (viewsReceipts(holder)) return '/payments/receipts';
  if (viewsPayouts(holder)) return '/payments/payouts';
  if (viewsStatements(holder)) return '/payments/statements';
  return viewsCheckOff(holder) ? '/payments/check-off' : '/payments/accounts';
};
