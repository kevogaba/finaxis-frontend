import { sumAtStorageScale } from './ledger.mts';
import { atCents } from './share-openings.mts';
import type { FakeLoanOpeningLine } from './state.mts';

/** The old loans of an opening batch, as both their own routes and the batch's submission read them. */
export function openingLoanTotals(lines: readonly FakeLoanOpeningLine[], batchId: string) {
  const own = lines.filter((line) => line.batchId === batchId);
  return [...new Set(own.map((line) => line.branchId))].sort().map((branchId) => {
    const at = own.filter((line) => line.branchId === branchId);
    const sum = (...parts: ('principal' | 'accruedInterest' | 'fees' | 'penalties')[]) =>
      atCents(sumAtStorageScale(at.flatMap((line) => parts.map((part) => line[part]))));
    return {
      branch_id: branchId,
      currency_code: 'KES',
      loans: at.length,
      principal: sum('principal'),
      accrued_interest: sum('accruedInterest'),
      fees_and_penalties: sum('fees', 'penalties'),
    };
  });
}
