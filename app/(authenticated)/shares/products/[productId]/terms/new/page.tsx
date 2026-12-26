import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { ShareProductProblem } from '@/modules/shares/products/components/share-product-problem';
import { ShareTermsForm } from '@/modules/shares/products/components/share-terms-form';
import {
  NEVER_PAID_BACK,
  proposesShareProducts,
} from '@/modules/shares/products/share-product-rules';
import { termsDefaults } from '@/modules/shares/products/share-product-schemas';
import {
  getCurrentTerms,
  getShareProduct,
  mappingSetOptions,
} from '@/modules/shares/products/share-product-service';

export const metadata: Metadata = { title: 'Share product terms' };

interface NewTermsPageProps {
  params: Promise<{ productId: string }>;
}

export default async function NewTermsPage({ params }: NewTermsPageProps) {
  const { productId } = await params;
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!proposesShareProducts(holder)) {
    return (
      <ShareProductProblem
        title="Set terms"
        problem={null}
        description="Your role doesn't let you propose share terms."
      />
    );
  }
  const [product, current, mappingSets] = await Promise.all([
    load(getShareProduct(productId)),
    load(getCurrentTerms(productId)),
    mappingSetOptions(holder),
  ]);
  if (!product.ok) return <ShareProductProblem title="Share product" problem={product.problem} />;

  const { name, shareClass, currencyCode } = product.value;
  const approved = current.ok ? current.value.approved : null;
  const sets = mappingSets?.sets ?? [];
  return (
    <>
      <PageHeader
        eyebrow={`Shares · ${name}`}
        title={approved ? 'Change terms' : 'Set terms'}
        description={`Someone else approves these terms before they apply. ${NEVER_PAID_BACK}`}
      />
      {!current.ok ? (
        <Paper>
          <ErrorState problem={current.problem} />
        </Paper>
      ) : current.value.pending !== null ? (
        <Paper>
          <EmptyState
            title="Other terms are waiting"
            description={`Version ${current.value.pending.versionNumber} must be decided or withdrawn before you propose new terms.`}
          />
        </Paper>
      ) : sets.length === 0 ? (
        <Paper>
          <EmptyState
            title={mappingSets === null ? "Mapping sets can't be read" : 'No approved mapping set'}
            description={
              mappingSets === null
                ? 'Terms name the account mapping set that shares post with. Ask your administrator for the permission to view mapping sets, or try again.'
                : 'Terms name the account mapping set that shares post with. Accounting has to approve one first.'
            }
          />
        </Paper>
      ) : (
        <SectionCard title="Terms">
          <ShareTermsForm
            product={{ id: product.value.id, shareClass, currencyCode }}
            defaults={termsDefaults(
              approved,
              sets.map(({ id }) => id),
            )}
            mappingSets={sets.map((set) => ({ value: set.id, label: `${set.name} (${set.code})` }))}
            moreMappingSets={mappingSets?.truncated ?? false}
            contextOrganisationId={selected.context.organization.id}
          />
        </SectionCard>
      )}
    </>
  );
}
