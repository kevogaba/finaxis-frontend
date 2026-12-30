import { compareAmounts, isPositiveAmount, subtractAmounts } from '@/lib/accounting/money';
import type { DepositAccount } from '../accounts/deposit-account-contract';
import { accountPath } from '../accounts/deposit-account-rules';
import { amountProblem } from '../accounts/deposit-account-schemas';
import type { DepositFamily } from '../families';
import { formatMoney } from '../products/deposit-product-rules';
import type { WithdrawalOutlook } from '../withdrawals/withdrawal-contract';

export const movePath = (accountId: string) => `${accountPath('savings', accountId)}/move`;
export const payOwedPath = (accountId: string) => `${accountPath('savings', accountId)}/pay-owed`;

/** What stands against a withdrawal alone: it is counted each month and goes out through a payout. */
const WITHDRAWALS_ONLY: ReadonlySet<string> = new Set([
  'deposits.withdrawal_limit_reached',
  'deposits.not_cleared_by_payouts',
]);
export const movingRefusals = (refusals: readonly string[]): readonly string[] =>
  refusals.filter((code) => !WITHDRAWALS_ONLY.has(code));

/** The most that can leave the account inside the society: what is available above what has to stay. */
export function mostToMove({
  available,
  minimumBalance,
}: Pick<WithdrawalOutlook, 'available' | 'minimumBalance'>): string {
  const most = subtractAmounts(available, minimumBalance ?? '0');
  return isPositiveAmount(most) ? most : '0';
}

/** The first thing wrong with an amount to move, or `null`. */
export function movingProblem(amount: string, most: string, currencyCode: string): string | null {
  const problem = amountProblem(amount, currencyCode);
  if (problem) return problem;
  if (!isPositiveAmount(amount)) return 'Enter an amount above zero.';
  return compareAmounts(amount, most) > 0
    ? `No more than ${formatMoney(most, currencyCode)} can leave the account now.`
    : null;
}

/** An account money can be moved to. */
export interface Destination {
  id: string;
  family: DepositFamily;
  /** The account as people know it, such as "Holiday savings, S-000001-ORDINARY". */
  label: string;
}

/** The choice of an account that isn't the member's. */
export const ANOTHER_MEMBER = 'another-member';

/** Of the member's other accounts, those money can go into from `from`, and how many need a permission
 * between branches that this person doesn't have. */
export function destinationsOf(
  from: Pick<DepositAccount, 'id' | 'currencyCode' | 'branchId'>,
  accounts: Record<DepositFamily, readonly DepositAccount[]>,
  reaches: (branchId: string) => boolean,
): { destinations: Destination[]; outOfReach: number } {
  const takesIn = (family: DepositFamily) =>
    accounts[family]
      .filter(
        ({ id, status, savings, currencyCode }) =>
          id !== from.id &&
          status !== 'CLOSED' &&
          savings?.termRunning !== true &&
          currencyCode === from.currencyCode,
      )
      .map((account) => ({ account, family }));
  const all = [...takesIn('savings'), ...takesIn('bosa')];
  const near = all.filter(({ account }) => reaches(account.branchId));
  return {
    destinations: near.map(({ account, family }) => ({
      id: account.id,
      family,
      label: accountLabel(account),
    })),
    outOfReach: all.length - near.length,
  };
}

export const accountLabel = ({
  savings,
  productName,
  accountNumber,
}: Pick<DepositAccount, 'savings' | 'productName' | 'accountNumber'>): string =>
  `${savings?.name ?? productName}, ${accountNumber}`;

/** What a member can have paid from savings. Deposits are money moved, not a payment. */
export const OWED = ['FEE', 'LOAN', 'SHARES'] as const;
export type Owed = (typeof OWED)[number];
export const OWED_LABELS: Record<Owed, string> = {
  FEE: 'Fees',
  LOAN: 'Loans',
  SHARES: 'Shares',
};
/** No kind chosen: the by-laws say what comes first. */
export const BY_ORDER = 'ALL';
