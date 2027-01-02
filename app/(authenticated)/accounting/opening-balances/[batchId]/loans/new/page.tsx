import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { ErrorState } from '@/components/data-display/error-state';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { OpeningDetailFormPage } from '@/modules/accounting/opening-balances/components/opening-detail-form-page';
import { LoanOpeningWizard } from '@/modules/lending/openings/components/loan-opening-wizard';
import {
  backToOpeningLoans,
  openingLoansPath,
} from '@/modules/lending/openings/loan-opening-rules';
import { openingLoanProducts } from '@/modules/lending/openings/loan-opening-service';

export const metadata: Metadata = { title: 'Add loan' };

interface AddLoanPageProps {
  params: Promise<{ batchId: string }>;
}

export default async function AddLoanPage({ params }: AddLoanPageProps) {
  const { batchId } = await params;
  return (
    <OpeningDetailFormPage
      batchId={batchId}
      back={backToOpeningLoans(batchId)}
      title="Add loan"
      description="If the old loan number is already listed, what you enter replaces it."
    >
      {async ({ batch, holder, organisationId }) => {
        const read = await load(openingLoanProducts(holder));
        if (!read.ok) {
          return (
            <Paper>
              <ErrorState problem={read.problem} />
            </Paper>
          );
        }
        return (
          <LoanOpeningWizard
            batchId={batch.id}
            currencyCode={batch.functionalCurrencyCode}
            openingDate={fromWireDate(batch.openingDate)}
            products={read.value?.products ?? null}
            moreProducts={read.value?.more ?? false}
            cancelHref={openingLoansPath(batch.id)}
            contextOrganisationId={organisationId}
          />
        );
      }}
    </OpeningDetailFormPage>
  );
}
