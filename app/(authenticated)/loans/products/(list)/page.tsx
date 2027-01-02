import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordProblem } from '@/components/data-display/record-problem';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readReceiptsOnly } from '@/modules/administration/settings/settings-service';
import { ReceiptsNeeded } from '@/modules/deposits/products/components/receipts-needed';
import { LoanProductTable } from '@/modules/lending/products/components/loan-product-table';
import {
  NEW_PRODUCT_PATH,
  PRODUCTS_PATH,
  proposesProducts,
  SECURITY_NOTE,
  viewsProducts,
  waitsForSecurity,
} from '@/modules/lending/products/loan-product-rules';
import { listLoanProducts, rulesOf } from '@/modules/lending/products/loan-product-service';

export const metadata: Metadata = { title: 'Loan products' };

interface LoanProductsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** What the institution lends, a page at a time. */
export default async function LoanProductsPage({ searchParams }: LoanProductsPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const proposes = proposesProducts(holder);
  const header = (
    <PageHeader
      eyebrow="Loans"
      title="Products"
      description="What members can borrow. Someone else approves the rates and rules of each."
      actions={
        proposes ? (
          <HeaderActions
            subject="products"
            primary={{ id: 'new', label: 'New product', href: NEW_PRODUCT_PATH }}
          />
        ) : undefined
      }
    />
  );
  const problem = (content: Parameters<typeof RecordProblem>[0]['problem']) => (
    <>
      {header}
      <RecordProblem subject="Products" problem={content} />
    </>
  );
  if (!viewsProducts(holder)) return problem(null);
  const [products, receiptsOnly] = await Promise.all([
    load(listLoanProducts(parsePaging(params, 20))),
    // Only somebody who can propose rules is stopped by it.
    proposes ? readReceiptsOnly(holder) : 'unknown',
  ]);
  if (!products.ok) return problem(products.problem);
  const { items, page } = products.value;
  const lastPage = lastPageIfPastEnd(page);
  if (lastPage !== null) {
    redirect(hrefWith(PRODUCTS_PATH, params, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  const rules = await rulesOf(items);
  const waits = [...rules.values()].some(
    ({ inForce }) => inForce !== null && waitsForSecurity(inForce.rules),
  );
  return (
    <>
      {header}
      <PageStack>
        {receiptsOnly === 'off' && <ReceiptsNeeded />}
        {waits && <Alert severity="warning">{SECURITY_NOTE}</Alert>}
        <ListNavigationProvider>
          <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
            <ListNavigationProgress />
            <ListBusyRegion>
              {items.length === 0 ? (
                <EmptyState
                  title="No loan products"
                  description="Members can borrow once a product is created and its rules are approved."
                />
              ) : (
                <LoanProductTable products={items} rules={rules} />
              )}
              <TablePaginationBar page={page} />
            </ListBusyRegion>
          </Paper>
        </ListNavigationProvider>
      </PageStack>
    </>
  );
}
