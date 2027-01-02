import {
  absoluteAmount,
  compareAmounts,
  subtractAmounts,
  sumAmounts,
  trimToMinorUnit,
} from '@/lib/accounting/money';

/**
 * What a module states behind a batch's control account line, such as each member's shares behind the
 * share capital, beside the line itself.
 */

/** A line of the batch on the control account, in the functional currency. */
export interface LedgerDetailLine {
  /** `null` is the head office. */
  branchId: string | null;
  side: 'DEBIT' | 'CREDIT';
  functionalAmount: string;
}

/** What the module's detail adds up to in one branch. */
export interface DetailTotal {
  branchId: string;
  currencyCode: string;
  amount: string;
  accounts: number;
}

export interface BranchDetail {
  branchId: string | null;
  /** What the batch's own line has on its account's side; negative on the other one. */
  ledger: string;
  members: string;
  accounts: number;
  /** How far apart they are, without a sign; `null` when they agree. */
  difference: string | null;
  /** Whether the members' total is the higher one. */
  membersHigher: boolean;
}

/**
 * The batch's line beside its detail, branch by branch. The platform submits the batch only when
 * they agree in every branch, and a member always counts in a branch, so a line of the head office
 * never can. What members owe is a debit, and what the society owes them a credit: `side` says which.
 */
export function compareDetail(
  ledger: readonly LedgerDetailLine[],
  totals: readonly DetailTotal[],
  currencyCode: string,
  side: LedgerDetailLine['side'] = 'CREDIT',
): BranchDetail[] {
  const other = side === 'CREDIT' ? 'DEBIT' : 'CREDIT';
  const branches = new Set<string | null>([
    ...ledger.map((line) => line.branchId),
    ...totals.map((total) => total.branchId),
  ]);
  const signed = (branchId: string | null, of: LedgerDetailLine['side']) =>
    sumAmounts(
      ledger
        .filter((line) => line.branchId === branchId && line.side === of)
        .map((line) => line.functionalAmount),
    );
  return [...branches].map((branchId) => {
    const own = totals.filter((total) => total.branchId === branchId);
    const ledgerAmount = subtractAmounts(signed(branchId, side), signed(branchId, other));
    const members = sumAmounts(own.map((total) => total.amount));
    const order = compareAmounts(members, ledgerAmount);
    return {
      branchId,
      ledger: trimToMinorUnit(ledgerAmount, currencyCode),
      members: trimToMinorUnit(members, currencyCode),
      accounts: own.reduce((count, total) => count + total.accounts, 0),
      difference:
        order === 0
          ? null
          : trimToMinorUnit(absoluteAmount(subtractAmounts(members, ledgerAmount)), currencyCode),
      membersHigher: order === 1,
    };
  });
}
