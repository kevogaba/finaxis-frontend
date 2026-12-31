import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { DepositProblemPage } from '@/modules/deposits/components/deposit-problem';
import { familyOfSlug } from '@/modules/deposits/families';
import { DepositProductForm } from '@/modules/deposits/products/components/deposit-product-form';
import { proposesProducts } from '@/modules/deposits/products/deposit-product-rules';

export const metadata: Metadata = { title: 'New product' };

const EYEBROW = 'Deposits and savings · Products';

export default async function NewDepositProductPage({
  params,
}: {
  params: Promise<{ family: string }>;
}) {
  const family = familyOfSlug((await params).family);
  if (family === null) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const title = family === 'savings' ? 'New savings product' : 'New member deposit product';
  if (!proposesProducts(permissionHolder(selected.profile), family)) {
    return (
      <DepositProblemPage
        eyebrow={EYEBROW}
        title={title}
        problem={null}
        description="Your role doesn't let you create these products."
      />
    );
  }
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title={title}
        description="These can't be changed later. You set the rates and the other rules next, and someone else approves them."
      />
      <SectionCard title="Product">
        <DepositProductForm
          family={family}
          contextOrganisationId={selected.context.organization.id}
        />
      </SectionCard>
    </>
  );
}
