import {
  absoluteAmount,
  compareAmounts,
  subtractAmounts,
  sumAmounts,
  trimToMinorUnit,
} from '@/lib/accounting/money';
import type { OpeningShareTotal } from './opening-shares-contract';

export const openingSharesPath = (batchId: string) =>
  `/accounting/opening-balances/${batchId}/member-shares`;

/** A line of the batch on the share capital control account, in the functional currency. */
export interface LedgerShareLine {
  /** `null` is the head office. */
  branchId: string | null;
  side: 'DEBIT' | 'CREDIT';
  functionalAmount: string;
}

export interface BranchShares {
  branchId: string | null;
  /** What the batch's own line credits; negative for a debit. */
  ledger: string;
  members: string;
  accounts: number;
  /** How far apart they are, without a sign; `null` when they agree. */
  difference: string | null;
  /** Whether the members' total is the higher one. */
  membersHigher: boolean;
}

/**
 * The batch's share capital beside the members' shares, branch by branch. The platform submits the
 * batch only when they agree in every branch, and a member always counts in a branch, so a line of
 * the head office never can.
 */
export function compareShares(
  ledger: readonly LedgerShareLine[],
  totals: readonly OpeningShareTotal[],
  currencyCode: string,
): BranchShares[] {
  const branches = new Set<string | null>([
    ...ledger.map((line) => line.branchId),
    ...totals.map((total) => total.branchId),
  ]);
  const signed = (branchId: string | null, side: LedgerShareLine['side']) =>
    sumAmounts(
      ledger
        .filter((line) => line.branchId === branchId && line.side === side)
        .map((line) => line.functionalAmount),
    );
  return [...branches].map((branchId) => {
    const own = totals.filter((total) => total.branchId === branchId);
    const ledgerAmount = subtractAmounts(signed(branchId, 'CREDIT'), signed(branchId, 'DEBIT'));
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
