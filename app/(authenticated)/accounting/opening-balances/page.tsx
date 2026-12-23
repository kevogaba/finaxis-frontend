import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { NewOpeningButton } from '@/modules/accounting/opening-balances/components/new-opening-button';
import { OpeningBatchesTable } from '@/modules/accounting/opening-balances/components/opening-batches-table';
import { parseOpeningBatchListQuery } from '@/modules/accounting/opening-balances/opening-query';
import {
  canPrepareOpeningBalances,
  canReadOpeningBalances,
} from '@/modules/accounting/opening-balances/opening-rules';
import { listOpeningBatches } from '@/modules/accounting/opening-balances/opening-service';
import { OPENING_BATCH_STATUSES } from '@/modules/accounting/reference-data';

export const metadata: Metadata = { title: 'Opening balances' };

const PATH = '/accounting/opening-balances';
const FORBIDDEN =
  'Opening balances need access across the organisation. Ask an administrator if you need it.';

interface OpeningBalancesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The opening-balance batches, newest first, a page at a time with the state in the URL. */
export default async function OpeningBalancesPage({ searchParams }: OpeningBalancesPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseOpeningBatchListQuery(params);
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const canRead = resolved !== null && canReadOpeningBalances(holder);

  const header = (
    <PageHeader
      eyebrow={accountingWorkspace.name}
      title="Opening balances"
      description="The balances your books start from. They post before any other journal, and only one set can be open at a time."
      actions={
        canRead && canPrepareOpeningBalances(holder) ? (
          <NewOpeningButton contextOrganisationId={resolved.context.organization.id} />
        ) : undefined
      }
    />
  );
  if (!canRead) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState description={FORBIDDEN} />
        </Paper>
      </>
    );
  }

  const batches = await load(listOpeningBatches(query));
  if (!batches.ok) {
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={batches.problem} />
        </Paper>
      </>
    );
  }
  const { items, page } = batches.value;
  const redirectPage = lastPageIfPastEnd(page);
  if (redirectPage !== null) {
    redirect(hrefWith(PATH, params, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }
  const people = await resolveUserNames(items.map((batch) => batch.createdBy));
  const total = page.totalItems;

  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            // No datetime field here, so the zone is unused.
            timeZone="UTC"
            resultLabel={`${String(total)} ${total === 1 ? 'batch' : 'batches'}`}
            fields={[
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: 'All statuses',
                options: OPENING_BATCH_STATUSES,
              },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {items.length === 0 ? (
              <EmptyState
                title="No opening balances"
                description={
                  query.status === undefined
                    ? 'Add the balances your books start from before you post anything else.'
                    : 'No opening balances have this status.'
                }
              />
            ) : (
              <OpeningBatchesTable batches={items} people={people} />
            )}
            <TablePaginationBar page={page} />
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
