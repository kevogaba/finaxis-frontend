'use client';

import {
  BranchTotals,
  DetailImportForm,
} from '@/modules/accounting/opening-balances/components/detail-import-form';
import { isPositiveAmount } from '@/lib/accounting/money';
import { formatMoney } from '../../products/loan-product-rules';
import { importOpeningLoans } from '../loan-opening-actions';
import type { LoanOpeningTotal } from '../loan-opening-contract';
import { LOAN_CSV_HEADER, loanProblemMessage } from '../loan-opening-csv';
import { openingLoansPath } from '../loan-opening-rules';

/** What is owed beside the principal, where there is any. */
function besides(total: LoanOpeningTotal | undefined): string {
  if (!total) return '';
  return (
    [
      [total.accruedInterest, 'of interest'],
      [total.feesAndPenalties, 'of charges and penalties'],
    ] as const
  )
    .filter(([amount]) => isPositiveAmount(amount))
    .map(([amount, what]) => `, and ${formatMoney(amount, total.currencyCode)} ${what}`)
    .join('');
}

interface LoanImportFormProps {
  batchId: string;
  branchNames: Readonly<Record<string, string>>;
  contextOrganisationId: string;
}

/** A file of old loans: choose it, check it, then load it. */
export function LoanImportForm({
  batchId,
  branchNames,
  contextOrganisationId,
}: LoanImportFormProps) {
  return (
    <DetailImportForm
      batchId={batchId}
      header={LOAN_CSV_HEADER}
      templateName="loans-template.csv"
      loadLabel="Load loans"
      leaveHref={openingLoansPath(batchId)}
      action={importOpeningLoans}
      messageOf={loanProblemMessage}
      outcome={({ fileTotals }) => (
        <BranchTotals
          heading="This file adds up to:"
          totals={fileTotals.map(({ branchId, currencyCode, principal, loans }) => ({
            branchId,
            currencyCode,
            amount: principal,
            accounts: loans,
          }))}
          unit={['loan', 'loans']}
          branchNames={branchNames}
          extra={(branchId) => besides(fileTotals.find((total) => total.branchId === branchId))}
        />
      )}
      contextOrganisationId={contextOrganisationId}
    />
  );
}
