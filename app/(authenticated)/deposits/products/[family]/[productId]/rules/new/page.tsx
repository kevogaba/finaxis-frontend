import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { readReceiptsOnly } from '@/modules/administration/settings/settings-service';
import { DepositProblemPage } from '@/modules/deposits/components/deposit-problem';
import { familyInfo, familyOfSlug } from '@/modules/deposits/families';
import { ProductRulesForm } from '@/modules/deposits/products/components/product-rules-form';
import { ReceiptsNeeded } from '@/modules/deposits/products/components/receipts-needed';
import {
  NEVER_WITHDRAWN,
  proposesProducts,
} from '@/modules/deposits/products/deposit-product-rules';
import { rulesDefaults } from '@/modules/deposits/products/deposit-product-schemas';
import {
  getCurrentRules,
  getDepositProduct,
} from '@/modules/deposits/products/deposit-product-service';
import { mappingSetOptions } from '@/modules/shares/products/share-product-service';

export const metadata: Metadata = { title: 'Propose product rules' };

interface NewRulesPageProps {
  params: Promise<{ family: string; productId: string }>;
}

export default async function NewRulesPage({ params }: NewRulesPageProps) {
  const { family: slug, productId } = await params;
  const family = familyOfSlug(slug);
  if (family === null) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const { name: familyName } = familyInfo(family);
  if (!proposesProducts(holder, family)) {
    return (
      <DepositProblemPage
        eyebrow={familyName}
        title="Set rules"
        problem={null}
        description="Your role doesn't let you propose rules for these products."
      />
    );
  }
  const [product, current, mappingSets, receiptsOnly] = await Promise.all([
    load(getDepositProduct(family, productId)),
    load(getCurrentRules(family, productId, holder)),
    mappingSetOptions(holder),
    readReceiptsOnly(holder),
  ]);
  if (!product.ok) {
    return <DepositProblemPage eyebrow={familyName} title="Product" problem={product.problem} />;
  }
  const approved = current.ok ? current.value.approved : null;
  const page = (content: ReactNode) => (
    <>
      <PageHeader
        eyebrow={`${familyName} · ${product.value.name}`}
        title={approved ? 'Propose new rules' : 'Set rules'}
        description={`Someone else approves these rules before they apply.${
          family === 'bosa' ? ` ${NEVER_WITHDRAWN}` : ''
        }`}
      />
      {content}
    </>
  );
  if (!current.ok) {
    return page(
      <Paper>
        <ErrorState problem={current.problem} />
      </Paper>,
    );
  }
  if (current.value.pending !== null) {
    return page(
      <Paper>
        <EmptyState
          title="Other rules are waiting"
          description={`Version ${current.value.pending.versionNumber} must be decided or withdrawn before you propose new rules.`}
        />
      </Paper>,
    );
  }
  if (receiptsOnly === 'off') return page(<ReceiptsNeeded />);
  const sets = mappingSets?.sets ?? [];
  if (sets.length === 0) {
    return page(
      <Paper>
        <EmptyState
          title={mappingSets === null ? "Mapping sets can't be read" : 'No approved mapping set'}
          description={
            mappingSets === null
              ? 'Rules name the account mapping set that the product posts with. Ask your administrator for the permission to view mapping sets, or try again.'
              : 'Rules name the account mapping set that the product posts with. Accounting has to approve one first.'
          }
        />
      </Paper>,
    );
  }
  const form = (
    <ProductRulesForm
      family={family}
      product={product.value}
      defaults={rulesDefaults(
        approved,
        sets.map(({ id }) => id),
      )}
      mappingSets={sets.map((set) => ({ value: set.id, label: `${set.name} (${set.code})` }))}
      moreMappingSets={mappingSets?.truncated ?? false}
      contextOrganisationId={selected.context.organization.id}
    />
  );
  // The savings form is in steps and brings its own card.
  return page(family === 'savings' ? form : <SectionCard title="Rules">{form}</SectionCard>);
}
