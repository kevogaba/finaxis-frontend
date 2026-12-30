import type { Metadata } from 'next';
import { SectionCard } from '@/components/data-display/section-card';
import { MemberSharesForm } from '@/modules/shares/openings/components/member-shares-form';
import { OpeningDetailFormPage } from '@/modules/accounting/opening-balances/components/opening-detail-form-page';
import { shareProductChoices } from '@/modules/shares/openings/opening-shares-service';
import { backToShares } from '@/modules/shares/openings/opening-shares-rules';

export const metadata: Metadata = { title: "Add member's shares" };

interface AddMemberSharesPageProps {
  params: Promise<{ batchId: string }>;
}

export default async function AddMemberSharesPage({ params }: AddMemberSharesPageProps) {
  const { batchId } = await params;
  return (
    <OpeningDetailFormPage
      batchId={batchId}
      back={backToShares(batchId)}
      title="Add member's shares"
      description="If this member is already listed for the product, what you enter replaces it."
    >
      {async ({ batch, holder, organisationId }) => {
        const choices = await shareProductChoices(holder);
        return (
          <SectionCard title="Member's shares">
            <MemberSharesForm
              batchId={batch.id}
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
