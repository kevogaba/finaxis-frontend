import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { ShareProductProblem } from '@/modules/shares/products/components/share-product-problem';
import { ShareProductTable } from '@/modules/shares/products/components/share-product-table';
import {
  PRODUCTS_PATH,
  proposesShareProducts,
} from '@/modules/shares/products/share-product-rules';
import { listShareProducts, newestTerms } from '@/modules/shares/products/share-product-service';
import { SHARE_PRODUCT_VIEW } from '@/modules/shares/shares-permissions';

export const metadata: Metadata = { title: 'Share products' };

interface ShareProductsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ShareProductsPage({ searchParams }: ShareProductsPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!canTenantWide(holder, SHARE_PRODUCT_VIEW)) {
    return <ShareProductProblem title="Share products" problem={null} />;
  }
  const products = await load(listShareProducts(parsePaging(params, 20)));
  if (!products.ok) {
    return <ShareProductProblem title="Share products" problem={products.problem} />;
  }
  const { items, page } = products.value;
  const lastPage = lastPageIfPastEnd(page);
  if (lastPage !== null) {
    redirect(hrefWith(PRODUCTS_PATH, params, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  const terms = await newestTerms(items.map(({ id }) => id));
  return (
    <>
      <PageHeader
        eyebrow="Shares"
        title="Share products"
        description="The kinds of shares members can hold, and the terms of each."
        actions={
          proposesShareProducts(holder) ? (
            <HeaderActions
              subject="share products"
              primary={{ id: 'new', label: 'New product', href: `${PRODUCTS_PATH}/new` }}
            />
          ) : undefined
        }
      />
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListNavigationProgress />
          <ListBusyRegion>
            {items.length === 0 ? (
              <EmptyState
                title="No share products"
                description="Members can hold shares once a product is created and its terms are approved."
              />
            ) : (
              <ShareProductTable products={items} terms={terms} />
            )}
            <TablePaginationBar page={page} />
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
