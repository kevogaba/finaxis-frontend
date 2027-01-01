import { withViews } from '@/auth/permission-views';
import { canActAtBranch, canAllAtBranch, canAnywhere } from '@/auth/permissions';
import type { PermissionHolder } from '@/auth/permissions';
import { compareAmounts, isPositiveAmount, sumAmounts } from '@/lib/accounting/money';
import { shortId } from '@/lib/format';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import type { DepositAccount } from '@/modules/deposits/accounts/deposit-account-contract';
import { FAMILIES, familyInfo, type DepositFamily } from '@/modules/deposits/families';
import type { DepositHold } from '@/modules/deposits/requests/deposit-request-contract';
import type { MemberExit } from '@/modules/members/exits/exit-contract';
import type { OffsetKind } from '@/modules/shares/requests/request-contract';
import { SHARE_OFFSET_REQUEST } from '@/modules/shares/shares-permissions';
import { APPLICATIONS_PATH } from '../applications/application-rules';
import type { Loan } from '../loans/loan-contract';
import {
  isLate,
  isRunning,
  loanPath,
  LOANS_API,
  memberLoansPath,
  viewsLoans,
} from '../loans/loan-rules';

export const LOAN_OFFSET = 'loan.offset';
export const offsetsApi = (loanId: string) => `${LOANS_API}/${loanId}/offsets`;
export const askOffsetPath = (loanId: string) => `${loanPath(loanId)}/offset`;

/** What a loan can be paid from. The two families of deposits are never added together. */
export const PAYERS = [...FAMILIES, 'shares'] as const;
export type Payer = DepositFamily | 'shares';

const askCode = (payer: Payer): string =>
  payer === 'shares' ? SHARE_OFFSET_REQUEST : familyInfo(payer).offsetManage;

/** Whether this person may ask that accounts of this kind, in this branch, pay a loan. */
export const asksFrom = (holder: PermissionHolder, payer: Payer, branchId: string): boolean =>
  canAllAtBranch(holder, withViews([askCode(payer)]), branchId);

/** Whether this person may ask that a loan of this branch is paid from anything at all. */
export const asksOffsetsAt = (holder: PermissionHolder, branchId: string): boolean =>
  canActAtBranch(holder, LOAN_OFFSET, branchId) &&
  PAYERS.some((payer) => canAnywhere(holder, askCode(payer)));

/** One account that can pay, as the form offers it. */
export interface PayingAccount {
  payer: Payer;
  id: string;
  /** "Everyday savings, S-GF-000001-ORDINARY". */
  label: string;
  /** The most that can be used of it for this loan. */
  most: string;
  /** Of it, what is kept for this very loan. `0` where nothing is. */
  pledged: string;
}

/** What is kept of this account for this loan: the platform names a pledge after the application of the
 * loan, or the loan itself where it was brought in without one, and the account. */
export function pledgedFor(
  { id, applicationId }: Pick<Loan, 'id' | 'applicationId'>,
  accountId: string,
  holds: readonly Pick<DepositHold, 'kind' | 'status' | 'reference' | 'amount'>[],
): string {
  const reference = `${applicationId ?? id}:${accountId}`;
  const mine = holds.filter(
    (hold) =>
      hold.kind === 'LOAN_COLLATERAL' && hold.status === 'ACTIVE' && hold.reference === reference,
  );
  return sumAmounts(['0', ...mine.map(({ amount }) => amount)]);
}

/** A closed or frozen account pays nothing, nor does one whose fixed or call deposit runs. */
export const canPay = ({ status, savings, balance }: DepositAccount): boolean =>
  (status === 'OPEN' || status === 'DORMANT') &&
  savings?.termRunning !== true &&
  isPositiveAmount(balance);

/** Why the law lets shares pay this loan: it is late, or the member is leaving. An unread member may be
 * leaving, and the platform decides. */
export const shareGrounds = (
  loan: Pick<Loan, 'status' | 'daysLate'>,
  memberStatus: string | undefined,
): OffsetKind[] => [
  ...(isLate(loan) ? (['DEFAULT_SEIZURE'] as const) : []),
  ...(memberStatus === undefined || memberStatus === 'EXITING' || memberStatus === 'EXITED'
    ? (['EXIT_NETTING'] as const)
    : []),
];

/** The lower of what the account can give and what clears the loan. */
export const mostFrom = (usable: string, clearance: string): string =>
  compareAmounts(usable, clearance) > 0 ? clearance : usable;

/** What a loan offset's own page knows of the loan it pays, before it offers Approve. */
export interface OffsetApproval {
  allowed: boolean;
  /** Why not, where it isn't. */
  refused?: string;
  secondPerson: SwitchState;
}

interface Approver {
  holder: PermissionHolder;
  /** What approving takes at the account's branch, beside the loan's own permission. */
  code: string;
  accountBranchId: string;
  selectedBranchId: string | null;
  /** The name of the loan's branch. */
  branchName: string;
}

/** Whether this person could approve it, apart from who asked. Approving pays the loan in the ledger of
 * the loan's branch, so that branch has to be selected. `null` is a loan they can't open. */
export function offsetApproval(
  loan: Pick<Loan, 'status' | 'branchId'> | null,
  { holder, code, accountBranchId, selectedBranchId, branchName }: Approver,
): Omit<OffsetApproval, 'secondPerson'> {
  const refused = (why: string) => ({ allowed: false, refused: why });
  if (loan === null) {
    return refused(
      'It pays a loan that you can’t open, so somebody who can open it approves this.',
    );
  }
  const may =
    canAllAtBranch(holder, withViews([LOAN_OFFSET]), loan.branchId) &&
    canAllAtBranch(holder, withViews([code]), accountBranchId);
  if (!may) return refused('Somebody who may also pay loans this way approves this.');
  if (!isRunning(loan)) {
    return refused(
      'The loan no longer runs, so nothing is left to pay and this can’t be approved.',
    );
  }
  return selectedBranchId === loan.branchId
    ? { allowed: true }
    : refused(`To approve it, select ${branchName} at the top of the page.`);
}

/** The loan of a request, which the platform names by its id alone (LG-14). */
export const offsetLoanText = (reference: string, loan: Pick<Loan, 'loanNumber'> | undefined) =>
  loan?.loanNumber ?? `Loan ${shortId(reference)}`;

/** What approving does, in its dialog. */
export const offsetEffect = (
  amount: string,
  accountNumber: string,
  loan: Pick<Loan, 'loanNumber'> | undefined,
): string =>
  `${amount} leaves ${accountNumber} now and pays ${loan ? `loan ${loan.loanNumber}` : 'the loan'}. What is due is paid first, and what remains lowers what was borrowed.`;

/** Where the loans that hold a member's exit are settled, for a reader who can open them. */
export function loanSettleLinks(
  { memberId, clearance }: Pick<MemberExit, 'memberId' | 'clearance'>,
  holder: PermissionHolder,
): { href: string; label: string }[] {
  const reasons = clearance.flatMap((one) => (one.product === 'lending' ? one.reasons : []));
  if (!viewsLoans(holder)) return [];
  return [
    ...(reasons.includes('loan_running')
      ? [{ href: memberLoansPath(memberId), label: 'Open the member’s loans' }]
      : []),
    ...(reasons.includes('loan_application_open')
      ? [{ href: APPLICATIONS_PATH, label: 'Open the applications for loans' }]
      : []),
  ];
}
