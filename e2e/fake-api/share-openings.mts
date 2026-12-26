import { atStorageScale, sumAtStorageScale } from './ledger.mts';
import type { FakeShareOpeningLine } from './state.mts';

/** The members' shares of an opening batch, as both its own routes and the batch's submission read
 * them. Amounts are at storage scale, and every seeded product is in KES. */

/** A KES amount as the platform sends it, with its two decimals. */
export const atCents = (amount: string): string => atStorageScale(amount).slice(0, -4);

export function openingShareTotals(lines: readonly FakeShareOpeningLine[], batchId: string) {
  const own = lines.filter((line) => line.batchId === batchId);
  return [...new Set(own.map((line) => line.branchId))].sort().map((branchId) => {
    const at = own.filter((line) => line.branchId === branchId);
    return {
      branch_id: branchId,
      currency_code: 'KES',
      amount: atCents(sumAtStorageScale(at.map((line) => line.amount))),
      accounts: at.length,
    };
  });
}
