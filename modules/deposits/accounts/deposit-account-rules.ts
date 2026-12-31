import {
  absoluteAmount,
  compareAmounts,
  isPositiveAmount,
  subtractAmounts,
  sumAmounts,
} from '@/lib/accounting/money';
import { withViews } from '@/auth/permission-views';
import { canActAtBranch, canAnywhere, type PermissionHolder } from '@/auth/permissions';
import { fromWireDate } from '@/lib/accounting/wire-date';
import type { BylawVersion } from '@/modules/administration/bylaws/bylaw-contract';
import { INTEREST_ROUTE_LABELS } from '@/modules/administration/bylaws/bylaw-rules';
import { FAMILIES, familyInfo, type DepositFamily } from '../families';
import { formatMoney, MONTH_NAMES } from '../products/deposit-product-rules';
import type {
  AccountStatus,
  DepositAccount,
  DepositMovement,
  MonthlyAmount,
  MovementType,
  StatedAccount,
} from './deposit-account-contract';

const accountsRoot = '/deposits/accounts';
export const accountPath = (family: DepositFamily, accountId: string) =>
  `${accountsRoot}/${familyInfo(family).slug}/${accountId}`;
export const statementPath = (family: DepositFamily, accountId: string) =>
  `${accountPath(family, accountId)}/statement`;
export const detailsPath = (accountId: string) => `${accountPath('savings', accountId)}/details`;
export const monthlyPath = (accountId: string) => `${accountPath('bosa', accountId)}/monthly`;
export const newMonthlyPath = (accountId: string) => `${monthlyPath(accountId)}/new`;
const OPEN_ACCOUNT_PATH = `${accountsRoot}/new`;
/** Where an account is opened, for one member where the page knows them. */
export const openAccountPath = (memberId?: string) =>
  memberId === undefined ? OPEN_ACCOUNT_PATH : `${OPEN_ACCOUNT_PATH}?member=${memberId}`;
export const memberDepositsPath = (memberId: string) => `/members/${memberId}/deposits`;

export const SCOPED_ACCOUNTS_NOTE = 'Only accounts of branches you can view are shown.';

/** Only savings go dormant: member deposits stay until the member leaves. */
export const statusesOf = (family: DepositFamily): readonly AccountStatus[] =>
  family === 'savings' ? ['OPEN', 'FROZEN', 'DORMANT', 'CLOSED'] : ['OPEN', 'FROZEN', 'CLOSED'];

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  CREDIT: 'Paid in',
  WITHDRAWAL: 'Taken out',
  TRANSFER_IN: 'Moved in',
  TRANSFER_OUT: 'Moved out',
  INTEREST: 'Interest',
  CHARGE: 'Charge',
  OFFSET: 'Used to pay a loan',
  REFUND: 'Paid back on leaving',
  UNCLAIMED: 'Given up as unclaimed',
  OPENING: 'Opening balance',
  REVERSAL: 'Undone',
};

export interface InOut {
  in: string | null;
  out: string | null;
}

/** A signed amount in its column. */
export function inOut(amount: string, currencyCode: string): InOut {
  const text = formatMoney(absoluteAmount(amount), currencyCode);
  return compareAmounts(amount, '0') < 0 ? { in: null, out: text } : { in: text, out: null };
}

/** What pledges and legal holds keep in the account, or `null` for nothing. A legal order may name more
 * than there is, and then all of it is kept. */
export function heldText({
  balance,
  availableBalance,
  currencyCode,
}: Pick<DepositAccount, 'balance' | 'availableBalance' | 'currencyCode'>): string | null {
  const held = subtractAmounts(balance, availableBalance);
  return isPositiveAmount(held) ? formatMoney(held, currencyCode) : null;
}

/** Where the yearly interest goes: the member's own choice, or the by-laws' where it is known. */
export function interestRouteText(
  route: DepositAccount['interestRoute'],
  bylaws: Pick<BylawVersion['parameters'], 'depositInterestRoute'> | null,
): string {
  if (route !== null) return INTEREST_ROUTE_LABELS[route];
  if (bylaws === null) return 'As the by-laws say';
  const followed = INTEREST_ROUTE_LABELS[bylaws.depositInterestRoute ?? 'DEPOSITS'];
  return `As the by-laws say (${followed.charAt(0).toLowerCase()}${followed.slice(1)})`;
}

/** What is on hold in an account and what is not, `null` where there is nothing to say. Only a
 * statement tells what is held, so without one (`heldAmount` null) the free part still shows. */
export function holdOf(
  { balance, availableBalance }: { balance: string; availableBalance: string },
  heldAmount: string | null,
): { held: string | null; free: string | null } {
  const held = heldAmount !== null && isPositiveAmount(heldAmount) ? heldAmount : null;
  const partly =
    held !== null || (heldAmount === null && compareAmounts(availableBalance, balance) < 0);
  return { held, free: partly ? availableBalance : null };
}

/** What the accounts hold together. `null` when some aren't listed or their currencies differ, because
 * a part of the money would read as all of it. */
export function totalHeld(accounts: readonly StatedAccount[], complete: boolean): string | null {
  const [first] = accounts;
  if (!first || !complete) return null;
  if (accounts.some(({ currencyCode }) => currencyCode !== first.currencyCode)) return null;
  return formatMoney(sumAmounts(accounts.map(({ balance }) => balance)), first.currencyCode);
}

export const isUndone = ({ reversedByMovementId }: DepositMovement): boolean =>
  reversedByMovementId !== null;

/** Whether this person opens and changes accounts of a family at any branch. */
const maintainsSomewhere = (holder: PermissionHolder, family: DepositFamily): boolean =>
  withViews([familyInfo(family).accountMaintain]).every((code) => canAnywhere(holder, code));

export const opensAccounts = (holder: PermissionHolder): boolean =>
  FAMILIES.some((family) => maintainsSomewhere(holder, family));

/** An account opens in the member's home branch, and is changed at its own. Nothing is posted, so
 * the selected branch only has to give the permission. */
export const maintainsAt = (
  holder: PermissionHolder,
  family: DepositFamily,
  branchId: string,
): boolean => canActAtBranch(holder, familyInfo(family).accountMaintain, branchId);

/** The families this person can open for the member now. */
export const opensFor = (
  holder: PermissionHolder,
  member: { status: string; homeBranchId: string },
): DepositFamily[] =>
  member.status === 'ACTIVE'
    ? FAMILIES.filter((family) => maintainsAt(holder, family, member.homeBranchId))
    : [];

export const changesAccount = (
  holder: PermissionHolder,
  family: DepositFamily,
  { status, branchId }: Pick<DepositAccount, 'status' | 'branchId'>,
): boolean => status !== 'CLOSED' && maintainsAt(holder, family, branchId);

/** `January 2027`, of an ISO date. */
export const monthText = (iso: string): string =>
  `${MONTH_NAMES[Number(iso.slice(5, 7)) - 1] ?? ''} ${iso.slice(0, 4)}`;

/** The first of this month and of the twelve after it: what a monthly amount can start on. */
export function startMonths(today: string): { value: string; label: string }[] {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1;
  return Array.from({ length: 13 }, (_, index) => {
    const at = month + index;
    const value = `${String(year + Math.floor(at / 12))}-${String((at % 12) + 1).padStart(2, '0')}-01`;
    return { value, label: monthText(value) };
  });
}

/** Of amounts listed the latest month first, the one that counts in the month of `today`, or `null`
 * where the member never agreed to one. */
export const amountNow = (amounts: readonly MonthlyAmount[], today: string): MonthlyAmount | null =>
  amounts.find(({ from }) => fromWireDate(from) <= today) ?? null;

export type AmountState = 'now' | 'later' | 'earlier' | 'replaced';

/** What became of each listed amount. */
export function amountStates(
  amounts: readonly MonthlyAmount[],
  now: MonthlyAmount | null,
  today: string,
): AmountState[] {
  return amounts.map((amount, index) => {
    if (amount.id === now?.id) return 'now';
    // For one month the last stated counts, and it is listed first.
    if (amount.from === now?.from || amounts[index - 1]?.from === amount.from) return 'replaced';
    return fromWireDate(amount.from) > today ? 'later' : 'earlier';
  });
}

/** What the member pays each month now: their own agreement, or else the by-laws' least. */
export function monthlyText(
  now: MonthlyAmount | null,
  bylaws: Pick<BylawVersion['parameters'], 'minimumMonthlyDeposit'> | null,
): string {
  if (now) {
    const amount = formatMoney(now.amount, now.currencyCode);
    return `${amount} since ${monthText(fromWireDate(now.from))}`;
  }
  const least = bylaws?.minimumMonthlyDeposit;
  if (least) return `${formatMoney(least.amount, least.currency)}, the least in the by-laws`;
  return bylaws === null ? 'As the by-laws say' : 'None agreed';
}
