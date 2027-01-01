import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readPeople } from '@/modules/members/changes/change-people';
import { RecordProblem } from '@/components/data-display/record-problem';
import type { DeclarationKind } from '../interest-contract';
import { parseDeclarationQuery } from '../interest-query';
import { INTEREST_PATH, LEAVING_RATES_PATH, statusOptions, viewsInterest } from '../interest-rules';
import { interestProducts, listDeclarations, productNamer } from '../interest-service';
import { DeclarationTable } from './interest-tables';

export interface InterestListPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The years' interest, or the rates for members who leave, a page at a time. */
export async function InterestListPage({
  kind,
  searchParams,
}: InterestListPageProps & { kind: DeclarationKind }) {
  const leaving = kind === 'INTERIM';
  const params = toSearchParams(await searchParams);
  const query = parseDeclarationQuery(params);
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsInterest(holder)) return <RecordProblem subject="Interest" problem={null} />;
  const [read, products, timeZone] = await Promise.all([
    load(listDeclarations(kind, query)),
    interestProducts(holder),
    getOrganisationTimeZone(),
  ]);
  const lastPage = read.ok ? lastPageIfPastEnd(read.value.page) : null;
  if (lastPage !== null) {
    redirect(
      hrefWith(leaving ? LEAVING_RATES_PATH : INTEREST_PATH, params, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }
  const items = read.ok ? read.value.items : [];
  const person = await readPeople(
    leaving ? items.map(({ decidedBy }) => decidedBy) : [],
    selected.profile,
  );
  const total = read.ok ? read.value.page.totalItems : 0;
  const things = leaving ? ['rate', 'rates'] : ['declaration', 'declarations'];
  const filtered = query.productId !== undefined || query.status !== undefined;
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={read.ok ? `${String(total)} ${things[total === 1 ? 0 : 1] ?? ''}` : ''}
          fields={[
            ...(products && products.options.length > 0
              ? [
                  {
                    kind: 'select' as const,
                    name: 'product_id',
                    label: 'Product',
                    allLabel: 'All products',
                    options: products.options,
                  },
                ]
              : []),
            {
              kind: 'select' as const,
              name: 'status',
              label: 'Status',
              allLabel: 'All statuses',
              options: statusOptions(kind),
            },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {(leaving || products?.more) && (
            <Box sx={{ display: 'grid', gap: 1.5, px: 4, py: 3 }}>
              {leaving && (
                <Alert severity="info" role="note">
                  Used when a member leaves before the year’s rate is declared. It pays nobody else.
                </Alert>
              )}
              {products?.more && (
                <Alert severity="info" role="note">
                  The Product filter offers the first 100 products.
                </Alert>
              )}
            </Box>
          )}
          {!read.ok ? (
            <ErrorState problem={read.problem} />
          ) : items.length === 0 ? (
            <EmptyState
              title={leaving ? 'No rates' : 'No interest declared'}
              description={
                filtered
                  ? 'Nothing matches these filters.'
                  : leaving
                    ? 'Without a rate, members who leave wait until the year’s rate is declared.'
                    : 'Once a year is over, declare the rate the members agreed to.'
              }
            />
          ) : (
            <DeclarationTable
              declarations={items}
              leaving={leaving}
              productName={productNamer(products)}
              person={person}
            />
          )}
          {read.ok && <TablePaginationBar page={read.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
