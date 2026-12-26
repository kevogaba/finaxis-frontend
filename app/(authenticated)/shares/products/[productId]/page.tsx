import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import CategoryOutlined from '@mui/icons-material/CategoryOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { DescriptionList } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { formatBusinessDate } from '@/lib/format';
import { ShareProductProblem } from '@/modules/shares/products/components/share-product-problem';
import { ShareTermsTable } from '@/modules/shares/products/components/share-terms-table';
import {
  NEVER_PAID_BACK,
  PRODUCTS_PATH,
  productPath,
  proposesShareProducts,
  SHARE_CLASS_LABELS,
  termItems,
} from '@/modules/shares/products/share-product-rules';
import {
  getCurrentTerms,
  getShareProduct,
  listShareTerms,
  mappingSetNames,
} from '@/modules/shares/products/share-product-service';
import { SHARE_PRODUCT_VIEW } from '@/modules/shares/shares-permissions';

export const metadata: Metadata = { title: 'Share product' };

interface ShareProductPageProps {
  params: Promise<{ productId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ShareProductPage({ params, searchParams }: ShareProductPageProps) {
  const { productId } = await params;
  const query = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!canTenantWide(holder, SHARE_PRODUCT_VIEW)) {
    return <ShareProductProblem title="Share product" problem={null} />;
  }
  const [product, current, versions] = await Promise.all([
    load(getShareProduct(productId)),
    load(getCurrentTerms(productId)),
    load(listShareTerms(productId, parsePaging(query, 10))),
  ]);
  if (!product.ok) return <ShareProductProblem title="Share product" problem={product.problem} />;
  if (versions.ok) {
    const lastPage = lastPageIfPastEnd(versions.value.page);
    if (lastPage !== null) {
      redirect(
        hrefWith(productPath(productId), query, {
          page: lastPage === 0 ? null : String(lastPage),
        }),
      );
    }
  }
  const { name, code, shareClass } = product.value;
  const approved = current.ok ? current.value.approved : null;
  const pending = current.ok ? current.value.pending : null;
  const proposes = proposesShareProducts(holder);
  const setName = await mappingSetNames(approved ? [approved.mappingSetId] : [], holder);
  return (
    <>
      <RecordHero
        back={{ href: PRODUCTS_PATH, label: 'Back to share products' }}
        avatar={{ kind: 'icon', icon: <CategoryOutlined /> }}
        eyebrow="Shares · Product"
        title={name}
        subtitle={`${code} · ${SHARE_CLASS_LABELS[shareClass]}`}
        actions={
          proposes && current.ok && pending === null ? (
            <HeaderActions
              subject={name}
              primary={{
                id: 'terms',
                label: approved ? 'Change terms' : 'Set terms',
                href: `${productPath(productId)}/terms/new`,
              }}
            />
          ) : undefined
        }
        note={
          proposes && pending !== null
            ? `Version ${pending.versionNumber} is waiting for approval. It must be decided or withdrawn before the terms can change again.`
            : undefined
        }
      />
      <PageStack>
        <SectionCard
          title="Approved terms"
          description={
            approved
              ? `Version ${approved.versionNumber}, from ${formatBusinessDate(approved.effectiveFrom, 'short')}. ${NEVER_PAID_BACK}`
              : NEVER_PAID_BACK
          }
        >
          {!current.ok ? (
            <ErrorState problem={current.problem} />
          ) : approved ? (
            <DescriptionList items={termItems(approved, setName(approved.mappingSetId))} />
          ) : (
            <EmptyState
              title="No approved terms"
              description="Members can hold these shares once terms are approved."
            />
          )}
        </SectionCard>
        <ListNavigationProvider>
          <SectionCard title="Versions" description="Every set of terms, the newest first.">
            <ListNavigationProgress />
            <ListBusyRegion>
              {!versions.ok ? (
                <ErrorState problem={versions.problem} />
              ) : versions.value.items.length === 0 ? (
                <EmptyState title="No versions" description="No terms were proposed yet." />
              ) : (
                <>
                  <ShareTermsTable versions={versions.value.items} />
                  <TablePaginationBar page={versions.value.page} />
                </>
              )}
            </ListBusyRegion>
          </SectionCard>
        </ListNavigationProvider>
      </PageStack>
    </>
  );
}
