import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { familyOfSlug } from '@/modules/deposits/families';
import { ProductVersionsTable } from '@/modules/deposits/products/components/product-versions-table';
import { versionsPath, viewsProducts } from '@/modules/deposits/products/deposit-product-rules';
import {
  getDepositProduct,
  listProductRules,
} from '@/modules/deposits/products/deposit-product-service';

export const metadata: Metadata = { title: 'Product versions' };

interface ProductVersionsPageProps {
  params: Promise<{ family: string; productId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ProductVersionsPage({
  params,
  searchParams,
}: ProductVersionsPageProps) {
  const { family: slug, productId } = await params;
  const query = toSearchParams(await searchParams);
  const family = familyOfSlug(slug);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  // The layout says why there is no record to show.
  if (family === null || !viewsProducts(holder, family)) return null;
  const [product, versions] = await Promise.all([
    load(getDepositProduct(family, productId)),
    load(listProductRules(family, productId, parsePaging(query, 20))),
  ]);
  if (!product.ok) return null;
  const lastPage = versions.ok ? lastPageIfPastEnd(versions.value.page) : null;
  if (lastPage !== null) {
    redirect(
      hrefWith(versionsPath(family, productId), query, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }
  return (
    <ListNavigationProvider>
      <SectionCard title="Versions" description="Every set of rules, the newest first.">
        <ListNavigationProgress />
        <ListBusyRegion>
          {!versions.ok ? (
            <ErrorState problem={versions.problem} />
          ) : versions.value.items.length === 0 ? (
            <EmptyState title="No versions" description="No rules were proposed yet." />
          ) : (
            <>
              <ProductVersionsTable
                family={family}
                type={product.value.type}
                versions={versions.value.items}
              />
              <TablePaginationBar page={versions.value.page} />
            </>
          )}
        </ListBusyRegion>
      </SectionCard>
    </ListNavigationProvider>
  );
}
