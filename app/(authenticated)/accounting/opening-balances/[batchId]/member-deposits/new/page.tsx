import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import { load } from '@/lib/api/load';
import { OpeningDetailFormPage } from '@/modules/accounting/opening-balances/components/opening-detail-form-page';
import { MemberDepositForm } from '@/modules/deposits/openings/components/member-deposit-form';
import { backToOpenings, OPENING_WORDS } from '@/modules/deposits/openings/deposit-opening-rules';
import { openingProducts } from '@/modules/deposits/openings/deposit-opening-service';

export const metadata: Metadata = { title: OPENING_WORDS.bosa.addTitle };

interface AddMemberDepositPageProps {
  params: Promise<{ batchId: string }>;
}

export default async function AddMemberDepositPage({ params }: AddMemberDepositPageProps) {
  const { batchId } = await params;
  return (
    <OpeningDetailFormPage
      batchId={batchId}
      back={backToOpenings('bosa', batchId)}
      title={OPENING_WORDS.bosa.addTitle}
      description="If this member is already listed for the product, what you enter replaces it."
    >
      {async ({ batch, holder, organisationId }) => {
        const read = await load(openingProducts('bosa', holder));
        if (!read.ok) {
          return (
            <Paper>
              <ErrorState problem={read.problem} />
            </Paper>
          );
        }
        const choices = read.value;
        return (
          <SectionCard title="Member's deposits">
            <MemberDepositForm
              batchId={batch.id}
              currencyCode={batch.functionalCurrencyCode}
              products={choices?.products ?? null}
              moreProducts={choices?.more ?? false}
              contextOrganisationId={organisationId}
            />
          </SectionCard>
        );
      }}
    </OpeningDetailFormPage>
  );
}
