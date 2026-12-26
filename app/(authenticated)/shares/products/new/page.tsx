import type { Metadata } from 'next';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { ShareProductForm } from '@/modules/shares/products/components/share-product-form';
import { ShareProductProblem } from '@/modules/shares/products/components/share-product-problem';
import { proposesShareProducts } from '@/modules/shares/products/share-product-rules';

export const metadata: Metadata = { title: 'New share product' };

export default async function NewShareProductPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  if (!proposesShareProducts(permissionHolder(selected.profile))) {
    return (
      <ShareProductProblem
        title="New share product"
        problem={null}
        description="Your role doesn't let you create share products."
      />
    );
  }
  return (
    <>
      <PageHeader
        eyebrow="Shares · Products"
        title="New share product"
        description="These can't be changed later. You set the price and the other terms next, and someone else approves them."
      />
      <SectionCard title="Product">
        <ShareProductForm contextOrganisationId={selected.context.organization.id} />
      </SectionCard>
    </>
  );
}
