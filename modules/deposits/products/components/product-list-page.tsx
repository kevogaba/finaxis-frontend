import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { PageStack } from '@/components/data-display/page-stack';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readReceiptsOnly } from '@/modules/administration/settings/settings-service';
import { RecordProblem } from '@/components/data-display/record-problem';
import { familyInfo, type DepositFamily } from '../../families';
import { proposesProducts, viewsProducts } from '../deposit-product-rules';
import { listDepositProducts, rulesOf } from '../deposit-product-service';
import { DepositProductTable } from './deposit-product-table';
import { ReceiptsNeeded } from './receipts-needed';

export interface ProductListPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One family's products, a page at a time. */
export async function ProductListPage({
  family,
  searchParams,
}: ProductListPageProps & { family: DepositFamily }) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!viewsProducts(holder, family)) {
    // The menu opens the savings tab, which a reader of member deposits alone doesn't have.
    if (family === 'savings' && viewsProducts(holder, 'bosa')) {
      redirect(familyInfo('bosa').productsPath);
    }
    return <RecordProblem subject="Products" problem={null} />;
  }
  const [products, receiptsOnly] = await Promise.all([
    load(listDepositProducts(family, parsePaging(params, 20))),
    // Only somebody who can propose rules is stopped by it.
    proposesProducts(holder, family) ? readReceiptsOnly(holder) : 'unknown',
  ]);
  if (!products.ok) return <RecordProblem subject="Products" problem={products.problem} />;
  const { items, page } = products.value;
  const lastPage = lastPageIfPastEnd(page);
  if (lastPage !== null) {
    redirect(
      hrefWith(familyInfo(family).productsPath, params, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }
  const rules = await rulesOf(
    family,
    items.map(({ id }) => id),
    holder,
  );
  return (
    <PageStack>
      {receiptsOnly === 'off' && <ReceiptsNeeded />}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListNavigationProgress />
          <ListBusyRegion>
            {items.length === 0 ? (
              <EmptyState
                title={family === 'savings' ? 'No savings products' : 'No member deposit products'}
                description="Members can save once a product is created and its rules are approved."
              />
            ) : (
              <DepositProductTable family={family} products={items} rules={rules} />
            )}
            <TablePaginationBar page={page} />
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </PageStack>
  );
}
