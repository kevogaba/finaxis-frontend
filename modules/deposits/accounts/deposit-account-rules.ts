import {
  absoluteAmount,
  compareAmounts,
  isPositiveAmount,
  subtractAmounts,
  sumAmounts,
} from '@/lib/accounting/money';
import type { BylawVersion } from '@/modules/administration/bylaws/bylaw-contract';
import { INTEREST_ROUTE_LABELS } from '@/modules/administration/bylaws/bylaw-rules';
import { familyInfo, type DepositFamily } from '../families';
import { formatMoney } from '../products/deposit-product-rules';
import type {
  AccountStatus,
  DepositAccount,
  DepositMovement,
  MovementType,
  StatedAccount,
} from './deposit-account-contract';

const accountsRoot = '/deposits/accounts';
export const accountPath = (family: DepositFamily, accountId: string) =>
  `${accountsRoot}/${familyInfo(family).slug}/${accountId}`;
export const statementPath = (family: DepositFamily, accountId: string) =>
  `${accountPath(family, accountId)}/statement`;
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
