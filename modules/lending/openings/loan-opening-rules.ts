import { isPositiveAmount } from '@/lib/accounting/money';
import type { ComparisonWords } from '@/modules/accounting/opening-balances/components/detail-comparison';
import type { DetailTotal } from '@/modules/accounting/opening-balances/opening-detail';
import type { LoanOpeningTotal } from './loan-opening-contract';

/** The Loans tab of a batch. */
export const openingLoansPath = (batchId: string) =>
  `/accounting/opening-balances/${batchId}/loans`;

export const backToOpeningLoans = (batchId: string) => ({
  href: openingLoansPath(batchId),
  label: 'Back to the loans',
});

export const PRINCIPAL_WORDS: ComparisonWords = {
  title: 'Loans by branch',
  accounts: 'Loans',
  members: 'Loans still owed',
  line: 'Loans line',
};
export const INTEREST_WORDS: ComparisonWords = {
  title: 'Interest owed by members, by branch',
  accounts: null,
  members: 'Interest owed by members',
  line: 'Interest line',
};
export const FEES_WORDS: ComparisonWords = {
  title: 'Charges and penalties by branch',
  accounts: null,
  members: 'Charges and penalties owed',
  line: 'Charges line',
};

type Part = 'principal' | 'accruedInterest' | 'feesAndPenalties';

/** One part of what the loans owe, as totals of its own. A branch that owes none of it is left out:
 * the platform wants no line there. */
export const partTotals = (totals: readonly LoanOpeningTotal[], part: Part): DetailTotal[] =>
  totals
    .filter((total) => isPositiveAmount(total[part]))
    .map(({ branchId, currencyCode, loans, ...amounts }) => ({
      branchId,
      currencyCode,
      amount: amounts[part],
      accounts: loans,
    }));
