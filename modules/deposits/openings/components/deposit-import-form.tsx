'use client';

import {
  BranchTotals,
  DetailImportForm,
} from '@/modules/accounting/opening-balances/components/detail-import-form';
import type { DepositFamily } from '../../families';
import { formatMoney } from '../../products/deposit-product-rules';
import { importMemberDeposits, importSavings } from '../deposit-opening-actions';
import { interestTotals } from '../deposit-opening-contract';
import { depositCsvHeader, depositProblemMessage } from '../deposit-opening-csv';
import { OPENING_WORDS, openingDepositsPath } from '../deposit-opening-rules';

const ACTIONS = { bosa: importMemberDeposits, savings: importSavings } as const;
const TEMPLATES = {
  bosa: 'member-deposits-template.csv',
  savings: 'savings-template.csv',
} as const;

interface DepositImportFormProps {
  family: DepositFamily;
  batchId: string;
  branchNames: Readonly<Record<string, string>>;
  contextOrganisationId: string;
}

/** A file of members' deposits or savings: choose it, check it, then load it. */
export function DepositImportForm({
  family,
  batchId,
  branchNames,
  contextOrganisationId,
}: DepositImportFormProps) {
  return (
    <DetailImportForm
      batchId={batchId}
      header={depositCsvHeader(family)}
      templateName={TEMPLATES[family]}
      loadLabel={OPENING_WORDS[family].load}
      leaveHref={openingDepositsPath(family, batchId)}
      action={ACTIONS[family]}
      messageOf={depositProblemMessage}
      outcome={({ fileTotals }) => {
        const owed = new Map(
          interestTotals(fileTotals).map((total) => [
            total.branchId,
            `, and ${formatMoney(total.amount, total.currencyCode)} of interest owed`,
          ]),
        );
        return (
          <BranchTotals
            heading="This file adds up to:"
            totals={fileTotals}
            branchNames={branchNames}
            extra={(branchId) => owed.get(branchId) ?? ''}
          />
        );
      }}
      contextOrganisationId={contextOrganisationId}
    />
  );
}
