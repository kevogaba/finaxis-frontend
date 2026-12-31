import { sumAtStorageScale } from './ledger.mts';
import { atCents } from './share-openings.mts';
import type { FakeDepositOpeningLine, RunState } from './state.mts';

/** Members' deposits and savings of an opening batch, as both their own routes and the batch's
 * submission read them. */

export type OpeningFamily = 'bosa' | 'savings';

export const isOfFamily = (state: RunState, productId: string, family: OpeningFamily): boolean => {
  const type = state.depositProducts?.find(({ id }) => id === productId)?.productType;
  return type !== undefined && (type === 'MEMBER_DEPOSIT') === (family === 'bosa');
};

export function openingDepositTotals(
  state: RunState,
  lines: readonly FakeDepositOpeningLine[],
  batchId: string,
  family: OpeningFamily,
) {
  const own = lines.filter(
    (line) => line.batchId === batchId && isOfFamily(state, line.productId, family),
  );
  return [...new Set(own.map((line) => line.branchId))].sort().map((branchId) => {
    const at = own.filter((line) => line.branchId === branchId);
    return {
      branch_id: branchId,
      currency_code: 'KES',
      amount: atCents(sumAtStorageScale(at.map((line) => line.amount))),
      accounts: at.length,
      accrued_interest: atCents(sumAtStorageScale(at.map((line) => line.accruedInterest ?? '0'))),
    };
  });
}
