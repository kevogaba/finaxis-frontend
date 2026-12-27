import {
  absoluteAmount,
  compareAmounts,
  subtractAmounts,
  sumAmounts,
} from '@/lib/accounting/money';
import type { BylawVersion } from '@/modules/administration/bylaws/bylaw-contract';
import { PAYOUT_ROUTE_LABELS } from '@/modules/administration/bylaws/bylaw-rules';
import { formatShareAmount } from '../products/share-product-rules';
import type { MovementType, ShareAccount, ShareMovement } from './share-account-contract';

export const SHARE_ACCOUNTS_PATH = '/shares/accounts';
export const shareAccountPath = (accountId: string) => `${SHARE_ACCOUNTS_PATH}/${accountId}`;
export const shareStatementPath = (accountId: string) => `${shareAccountPath(accountId)}/statement`;
export const memberSharesPath = (memberId: string) => `/members/${memberId}/shares`;

export const SCOPED_ACCOUNTS_NOTE = 'Only accounts of branches you can view are shown.';

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  CONTRIBUTION: 'Payment',
  TRANSFER_IN: 'Received from another member',
  TRANSFER_OUT: 'Transferred to another member',
  REFUND: 'Paid back',
  OFFSET: 'Used to pay a loan',
  SEIZURE: 'Taken for an unpaid loan',
  REINVESTMENT: 'Dividend turned into shares',
  OPENING: 'Opening balance',
  REVERSAL: 'Reversal',
};

/** The platform's own references: `transfer:<id>` and its like say nothing to a reader. */
const INTERNAL = /^(reversal|transfer|opening|offset|dividend|dividend-arrears):/;
const OFFICER = 'officer:';

/** The receipt number an officer typed, or another system's own reference; `null` for a movement
 * the platform made. */
export function movementReference({
  sourceReference,
}: Pick<ShareMovement, 'sourceReference'>): string | null {
  if (sourceReference.startsWith(OFFICER)) return sourceReference.slice(OFFICER.length);
  return INTERNAL.test(sourceReference) ? null : sourceReference;
}

export interface InOut {
  in: string | null;
  out: string | null;
}

/** A signed amount in its statement column. */
export function inOut(amount: string, currencyCode: string): InOut {
  const text = formatShareAmount(absoluteAmount(amount), currencyCode);
  return compareAmounts(amount, '0') < 0 ? { in: null, out: text } : { in: text, out: null };
}

/** Where the account's dividends go: the member's own choice, or the by-laws' where it is known. */
export function payoutText(
  route: ShareAccount['payoutRoute'],
  bylaws: Pick<BylawVersion['parameters'], 'dividendDefaultPayoutRoute'> | null,
): string {
  if (route !== null) return PAYOUT_ROUTE_LABELS[route];
  if (bylaws === null) return 'As the by-laws say';
  const followed = PAYOUT_ROUTE_LABELS[bylaws.dividendDefaultPayoutRoute ?? 'PAYABLE'];
  return `As the by-laws say (${followed.charAt(0).toLowerCase()}${followed.slice(1)})`;
}

/** What a member holds in all, and how it stands against the least the by-laws ask for. Only
 * compulsory shares count towards the least. `complete` is false when some accounts are not listed,
 * and nothing is then added up. */
export function holdings(
  accounts: readonly ShareAccount[],
  complete: boolean,
  bylaws: Pick<BylawVersion['parameters'], 'minimumShareCapital'> | null,
): { label: string; value: string }[] {
  const [first] = accounts;
  if (!first || !complete) return [];
  const currency = first.currencyCode;
  if (accounts.some((account) => account.currencyCode !== currency)) return [];
  const paid = sumAmounts(accounts.map((account) => account.paidAmount));
  const least = bylaws?.minimumShareCapital;
  const rows = [{ label: 'Paid for shares', value: formatShareAmount(paid, currency) }];
  if (least?.currency !== currency) return rows;
  const compulsory = sumAmounts([
    '0',
    ...accounts
      .filter(({ shareClass }) => shareClass === 'COMPULSORY')
      .map((account) => account.paidAmount),
  ]);
  const left = subtractAmounts(least.amount, compulsory);
  return [
    ...rows,
    {
      label: 'Least to hold in compulsory shares',
      value: `${formatShareAmount(least.amount, currency)} (${
        compareAmounts(left, '0') > 0 ? `${formatShareAmount(left, currency)} to go` : 'reached'
      })`,
    },
  ];
}
