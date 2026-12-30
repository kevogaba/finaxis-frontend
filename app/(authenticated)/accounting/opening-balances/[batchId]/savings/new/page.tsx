import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { ErrorState } from '@/components/data-display/error-state';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { OpeningDetailFormPage } from '@/modules/accounting/opening-balances/components/opening-detail-form-page';
import { SavingsOpeningWizard } from '@/modules/deposits/openings/components/savings-opening-wizard';
import { backToOpenings, OPENING_WORDS } from '@/modules/deposits/openings/deposit-opening-rules';
import { openingProducts } from '@/modules/deposits/openings/deposit-opening-service';

export const metadata: Metadata = { title: OPENING_WORDS.savings.addTitle };

interface AddSavingsAccountPageProps {
  params: Promise<{ batchId: string }>;
}

export default async function AddSavingsAccountPage({ params }: AddSavingsAccountPageProps) {
  const { batchId } = await params;
  return (
    <OpeningDetailFormPage
      batchId={batchId}
      back={backToOpenings('savings', batchId)}
      title={OPENING_WORDS.savings.addTitle}
      description="If the old account number is already listed for the product, what you enter replaces it."
    >
      {async ({ batch, holder, organisationId }) => {
        const read = await load(openingProducts('savings', holder));
        if (!read.ok) {
          return (
            <Paper>
              <ErrorState problem={read.problem} />
            </Paper>
          );
        }
        const choices = read.value;
        return (
          <SavingsOpeningWizard
            batchId={batch.id}
            currencyCode={batch.functionalCurrencyCode}
            openingDate={fromWireDate(batch.openingDate)}
            products={choices?.products ?? null}
            moreProducts={choices?.more ?? false}
            contextOrganisationId={organisationId}
          />
        );
      }}
    </OpeningDetailFormPage>
  );
}
