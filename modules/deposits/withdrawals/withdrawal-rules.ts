import { withViews } from '@/auth/permission-views';
import { canActAtBranch, canAnywhere, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import { compareAmounts, isPositiveAmount, subtractAmounts } from '@/lib/accounting/money';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate } from '@/lib/format';
import type { Payout } from '@/modules/payments/payouts/payout-contract';
import { paidByFile, paidByTeller } from '@/modules/payments/payouts/payout-rules';
import type { DepositAccount } from '../accounts/deposit-account-contract';
import { accountPath } from '../accounts/deposit-account-rules';
import { formatMoney } from '../products/deposit-product-rules';
import { amountProblem } from '../accounts/deposit-account-schemas';
import type { Withdrawal, WithdrawalOutlook, WithdrawalStatus } from './withdrawal-contract';

export const WITHDRAWALS_PATH = '/deposits/withdrawals';
export const NOTICES_PATH = `${WITHDRAWALS_PATH}/notices`;
export const withdrawalPath = (withdrawalId: string) => `${WITHDRAWALS_PATH}/${withdrawalId}`;
export const payNoticePath = (withdrawalId: string) => `${withdrawalPath(withdrawalId)}/pay`;
export const takeOutPath = (accountId: string) => `${accountPath('savings', accountId)}/withdraw`;

export const SCOPED_WITHDRAWALS_NOTE = 'Only withdrawals of branches you can view are shown.';

export const WITHDRAW = 'savings.withdraw';
export const TRANSFER = 'savings.transfer';
export type TakingCode = typeof WITHDRAW | typeof TRANSFER;

export const WITHDRAWAL_LABELS: Record<WithdrawalStatus, string> = {
  POSTED: 'Taken out',
  NOTICE: 'Notice given',
  RETURNED: 'Back in the account',
  CANCELLED: 'Notice taken back',
};
export const WITHDRAWAL_TONES: Record<WithdrawalStatus, StatusTone> = {
  POSTED: 'success',
  NOTICE: 'warning',
  RETURNED: 'error',
  CANCELLED: 'default',
};

export const withdrawsSomewhere = (holder: PermissionHolder): boolean =>
  withViews([WITHDRAW]).every((code) => canAnywhere(holder, code));

/** Whether this person takes savings from an account of `branchId` now, with the permission `code`. The
 * ledger posts only into the branch the session has selected, so at another they select it first. */
export function takesFrom(
  holder: PermissionHolder,
  code: TakingCode,
  selectedBranchId: string | null,
  branchId: string,
): 'ready' | 'select-branch' | 'none' {
  if (!canActAtBranch(holder, code, branchId)) return 'none';
  return branchId === selectedBranchId ? 'ready' : 'select-branch';
}
export const withdrawsAt = (
  holder: PermissionHolder,
  selectedBranchId: string | null,
  branchId: string,
) => takesFrom(holder, WITHDRAW, selectedBranchId, branchId);

/** Whether the account's page offers taking money from it with `code`: the form says what else is in the
 * way. */
export const offersTaking = (
  holder: PermissionHolder,
  code: TakingCode,
  { status, savings, branchId }: Pick<DepositAccount, 'status' | 'savings' | 'branchId'>,
): boolean =>
  savings !== null &&
  !savings.termRunning &&
  status === 'OPEN' &&
  canActAtBranch(holder, code, branchId);
export const offersWithdrawal = (
  holder: PermissionHolder,
  account: Pick<DepositAccount, 'status' | 'savings' | 'branchId'>,
) => offersTaking(holder, WITHDRAW, account);

/** Why nothing can be taken out, by the platform's code. */
const REFUSALS: Readonly<Record<string, string>> = {
  'deposits.member_restricted':
    'The member can’t take money out as they stand. Their record says what has to be put right, such as an expired identity document.',
  'deposits.withdrawal_not_allowed':
    'Member deposits are paid back only when the member leaves the society.',
  'deposits.account_not_open':
    'The account isn’t open. A frozen account has to be released first, and a dormant one put back in use.',
  'deposits.account_closed': 'The account is closed.',
  'deposits.term_running': 'The money is fixed for a period. It can be taken out once that ends.',
  'deposits.product_not_in_force': 'The product has no approved rules in force today.',
  'deposits.not_withdrawable_now':
    'The product only lets money out between set months of the year.',
  'deposits.withdrawal_limit_reached':
    'The member has made every withdrawal the product allows this month.',
  'deposits.not_cleared_by_payouts':
    'The product’s posting rules don’t send withdrawals to the payouts clearing account. Ask whoever keeps the accounts to correct them.',
};
export const withdrawalRefusals = (codes: readonly string[]): string[] =>
  codes.map((code) => REFUSALS[code] ?? 'The platform doesn’t allow it now.');
export const EXPLAINED_REFUSALS = Object.entries(REFUSALS).map(
  ([code, text]) => [code, `Nothing was taken out. ${text}`] as const,
);

/** Which posting rules decide a refusal by the ledger. */
export const PRODUCT_RULES = "the savings product's posting rules";

/** Whether the by-laws ask for notice of this amount. */
export const needsNotice = (
  { noticeAbove }: Pick<WithdrawalOutlook, 'noticeAbove'>,
  amount: string,
): boolean => noticeAbove !== null && compareAmounts(amount, noticeAbove) > 0;

type Limits = Pick<
  WithdrawalOutlook,
  'maximum' | 'noticeAbove' | 'currencyCode' | 'balance' | 'available' | 'charge'
>;

/** The first thing wrong with an amount to take out, or `null`. A notice may name more than there is:
 * the member can still pay it in. */
export function withdrawalProblem(amount: string, limits: Limits): string | null {
  const { currencyCode, maximum } = limits;
  const problem = amountProblem(amount, currencyCode);
  if (problem) return problem;
  if (!isPositiveAmount(amount)) return 'Enter an amount above zero.';
  return !needsNotice(limits, amount) && compareAmounts(amount, maximum) > 0
    ? `No more than ${formatMoney(maximum, currencyCode)} can be taken out now.`
    : null;
}

/** What the account holds once this much is taken: the charge comes from what is left that is not on
 * hold, and is never more than that. `null` until an amount is typed that can be taken now. */
export function leftAfter(amount: string, limits: Limits): string | null {
  if (withdrawalProblem(amount, limits) !== null || needsNotice(limits, amount)) return null;
  const left = subtractAmounts(limits.balance, amount);
  if (limits.charge === null) return left;
  const free = subtractAmounts(limits.available, amount);
  return subtractAmounts(left, compareAmounts(limits.charge, free) > 0 ? free : limits.charge);
}

/** The same in words, for whoever takes it out. */
export function whatStays(amount: string, limits: Limits): string | null {
  const left = leftAfter(amount, limits);
  if (left === null) return null;
  const { charge, currencyCode } = limits;
  const after = charge === null ? '' : ` after a charge of ${formatMoney(charge, currencyCode)}`;
  return `${formatMoney(left, currencyCode)} stays in the account${after}.`;
}

/** The day `days` after an ISO date. */
export function daysAfter(iso: string, days: number): string {
  const day = new Date(`${iso}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** Whether a notice's days are over on `today` (ISO). */
export const noticeIsOver = (
  { status, availableOn }: Pick<Withdrawal, 'status' | 'availableOn'>,
  today: string,
): boolean => status === 'NOTICE' && availableOn !== null && fromWireDate(availableOn) <= today;

type Leaving = Pick<Payout, 'status' | 'channel' | 'tellerDecides'>;

/** Where the money is now, or `null` where the reader may not see the payout. */
export function whereItIs(
  { status, availableOn }: Pick<Withdrawal, 'status' | 'availableOn'>,
  payout: Leaving | null,
): string | null {
  if (status === 'NOTICE') {
    return availableOn === null
      ? null
      : `Can be paid from ${formatBusinessDate(availableOn, 'short')}`;
  }
  if (payout === null) return null;
  switch (payout.status) {
    case 'PENDING':
    case 'APPROVED':
      if (paidByTeller(payout) || payout.channel === 'CASH') return 'Waiting at the till';
      if (paidByFile(payout.channel)) return 'Waiting for a payment file';
      return 'Waiting for a cheque';
    case 'ISSUED':
      return payout.channel === 'CHEQUE' ? 'Cheque given to the member' : 'Sent';
    case 'CONFIRMED':
      return 'Paid';
    case 'FAILED':
      return 'The payment failed';
    case 'CANCELLED':
      return 'The payment was cancelled';
  }
}
