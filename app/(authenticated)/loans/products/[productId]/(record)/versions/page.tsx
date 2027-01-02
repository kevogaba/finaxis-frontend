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
import { LoanVersionsTable } from '@/modules/lending/products/components/loan-versions-table';
import { versionsPath, viewsProducts } from '@/modules/lending/products/loan-product-rules';
import { getLoanProduct, listLoanVersions } from '@/modules/lending/products/loan-product-service';

export const metadata: Metadata = { title: 'Product versions' };

interface LoanVersionsPageProps {
  params: Promise<{ productId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function LoanVersionsPage({ params, searchParams }: LoanVersionsPageProps) {
  const { productId } = await params;
  const query = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  // The layout says why there is no record to show.
  if (!viewsProducts(holder)) return null;
  const [product, versions] = await Promise.all([
    load(getLoanProduct(productId)),
    load(listLoanVersions(productId, parsePaging(query, 20))),
  ]);
  if (!product.ok) return null;
  const lastPage = versions.ok ? lastPageIfPastEnd(versions.value.page) : null;
  if (lastPage !== null) {
    redirect(
      hrefWith(versionsPath(productId), query, {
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
              <LoanVersionsTable versions={versions.value.items} />
              <TablePaginationBar page={versions.value.page} />
            </>
          )}
        </ListBusyRegion>
      </SectionCard>
    </ListNavigationProvider>
  );
}
