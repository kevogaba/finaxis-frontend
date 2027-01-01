import type { Metadata } from 'next';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { LoanProductForm } from '@/modules/lending/products/components/loan-product-form';
import { proposesProducts } from '@/modules/lending/products/loan-product-rules';

const TITLE = 'New loan product';
const EYEBROW = 'Loans · Products';
export const metadata: Metadata = { title: TITLE };

export default async function NewLoanProductPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  if (!proposesProducts(permissionHolder(selected.profile))) {
    return (
      <RecordProblemPage
        eyebrow={EYEBROW}
        title={TITLE}
        problem={null}
        description="Your role doesn't let you create loan products."
      />
    );
  }
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title={TITLE}
        description="The name and the code can't be changed later. You set the rate and the other rules next, and someone else approves them."
      />
      <SectionCard title="Product">
        <LoanProductForm contextOrganisationId={selected.context.organization.id} />
      </SectionCard>
    </>
  );
}
