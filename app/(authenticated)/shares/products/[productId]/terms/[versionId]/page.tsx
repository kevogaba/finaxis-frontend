import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import CategoryOutlined from '@mui/icons-material/CategoryOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import { ShareProductProblem } from '@/modules/shares/products/components/share-product-problem';
import { ShareTermsActions } from '@/modules/shares/products/components/share-terms-actions';
import { TermChangesTable } from '@/modules/shares/products/components/share-terms-table';
import {
  NEVER_PAID_BACK,
  productPath,
  termChanges,
  termItems,
  termsActs,
  withoutComparison,
} from '@/modules/shares/products/share-product-rules';
import {
  getCurrentTerms,
  getShareProduct,
  getShareTerms,
  mappingSetNames,
  readTermsSwitch,
} from '@/modules/shares/products/share-product-service';
import { SHARE_PRODUCT_VIEW } from '@/modules/shares/shares-permissions';

export const metadata: Metadata = { title: 'Share product terms' };

const TITLE = 'Share terms';

interface ShareTermsPageProps {
  params: Promise<{ productId: string; versionId: string }>;
}

export default async function ShareTermsPage({ params }: ShareTermsPageProps) {
  const { productId, versionId } = await params;
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!canTenantWide(holder, SHARE_PRODUCT_VIEW)) {
    return <ShareProductProblem title={TITLE} problem={null} />;
  }
  const [product, read, timeZone] = await Promise.all([
    load(getShareProduct(productId)),
    load(getShareTerms(versionId)),
    getOrganisationTimeZone(),
  ]);
  if (!read.ok) return <ShareProductProblem title={TITLE} problem={read.problem} />;
  if (!product.ok) return <ShareProductProblem title={TITLE} problem={product.problem} />;
  const terms = read.value;
  if (terms.productId !== product.value.id) {
    // An address put together by hand: the version belongs to another product.
    return (
      <>
        <PageHeader eyebrow="Shares · Products" title={TITLE} />
        <Paper>
          <EmptyState
            title="Share terms not found"
            description="This product has no such version."
          />
        </Paper>
      </>
    );
  }

  const userId = selected.profile.user_id;
  const isPending = terms.status === 'PENDING';
  const [current, secondPerson, people] = await Promise.all([
    isPending ? load(getCurrentTerms(productId)) : null,
    readTermsSwitch(terms, userId, holder),
    resolveUserNames([terms.proposedBy, terms.decidedBy].filter((id) => id !== null)),
  ]);
  const approved = current?.ok ? current.value.approved : null;
  const setName = await mappingSetNames(
    [terms, ...(approved ? [approved] : [])].map(({ mappingSetId }) => mappingSetId),
    holder,
  );
  const changes = approved ? termChanges(approved, terms, setName) : [];
  const unread = current !== null && !current.ok ? current.problem : null;
  const decision = termsActs(terms, userId, holder, secondPerson);
  const { acts, note } = unread === null ? decision : withoutComparison(decision);

  const person = (id: string | null) => (id === null ? '—' : (people.get(id) ?? shortId(id)));
  const at = (iso: string | null) => {
    if (iso === null) return '—';
    const when = formatInstant(iso, timeZone);
    return `${when.date} · ${when.time}`;
  };
  const from = formatBusinessDate(terms.effectiveFrom, 'short');
  const to = terms.effectiveTo === null ? null : formatBusinessDate(terms.effectiveTo, 'short');
  const title = `Version ${terms.versionNumber}`;
  const details: DescriptionItem[] = [
    { label: 'In force from', value: from },
    { label: 'In force to', value: to ?? 'Open' },
    { label: "Regulator's approval", value: terms.regulatorApprovalReference ?? 'Not recorded' },
    { label: 'Proposed by', value: person(terms.proposedBy) },
    { label: `Proposed (${timeZone})`, value: at(terms.proposedAt) },
    ...(isPending
      ? []
      : [
          { label: 'Decided by', value: person(terms.decidedBy) },
          { label: `Decided (${timeZone})`, value: at(terms.decidedAt) },
          { label: 'Decision reason', value: terms.decisionReason ?? '—' },
        ]),
    { label: 'Version ID', value: <CopyIdButton value={terms.id} label="Share terms ID" /> },
  ];
  return (
    <>
      <RecordHero
        back={{ href: productPath(productId), label: `Back to ${product.value.name}` }}
        avatar={{ kind: 'icon', icon: <CategoryOutlined /> }}
        eyebrow={`Shares · ${product.value.name}`}
        title={title}
        subtitle={to === null ? `From ${from}` : `${from} to ${to}`}
        status={<StatusChip value={terms.status} />}
        actions={
          acts.length > 0 ? (
            <ShareTermsActions
              versionId={terms.id}
              subject={title}
              acts={acts}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
        note={note}
      />
      <PageStack>
        {unread !== null && (
          <SectionCard title="What changes">
            <ErrorState problem={unread} />
          </SectionCard>
        )}
        {approved !== null && (
          <SectionCard
            title="What changes"
            description={`Beside version ${approved.versionNumber}, the approved terms.`}
          >
            {changes.length > 0 ? (
              <TermChangesTable changes={changes} />
            ) : (
              <EmptyState
                title="Only the dates differ"
                description="Every term stays as it is approved now."
              />
            )}
          </SectionCard>
        )}
        <SectionCard title="Terms" description={NEVER_PAID_BACK}>
          <DescriptionList items={termItems(terms, setName(terms.mappingSetId))} />
        </SectionCard>
        <SectionCard
          title="Details"
          description="When they apply, and who proposed and decided them."
        >
          <DescriptionList items={details} />
        </SectionCard>
      </PageStack>
    </>
  );
}
