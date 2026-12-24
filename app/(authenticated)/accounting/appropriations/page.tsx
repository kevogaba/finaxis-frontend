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
import { HeaderActions } from '@/components/data-display/header-actions';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { AppropriationsTable } from '@/modules/accounting/appropriations/components/appropriations-table';
import { parseAppropriationListQuery } from '@/modules/accounting/appropriations/appropriation-query';
import {
  canPrepareAppropriations,
  canReadAppropriations,
} from '@/modules/accounting/appropriations/appropriation-rules';
import { listAppropriations } from '@/modules/accounting/appropriations/appropriation-service';
import { APPROPRIATION_STATUSES } from '@/modules/accounting/reference-data';

export const metadata: Metadata = { title: 'Surplus appropriation' };

const PATH = '/accounting/appropriations';
const FORBIDDEN =
  'Surplus appropriations need access across the organisation. Ask an administrator if you need it.';

interface AppropriationsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The surplus appropriations, newest first, a page at a time with the state in the URL. */
export default async function AppropriationsPage({ searchParams }: AppropriationsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseAppropriationListQuery(params);
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const canRead = resolved !== null && canReadAppropriations(holder);

  const header = (
    <PageHeader
      eyebrow={accountingWorkspace.name}
      title="Surplus appropriation"
      description="How each year's surplus moves from retained earnings to the reserves, as the AGM resolved."
      actions={
        canPrepareAppropriations(holder) && (
          <HeaderActions
            subject="surplus appropriation"
            primary={{ id: 'new', label: 'New appropriation', href: `${PATH}/new` }}
          />
        )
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

  const read = await load(listAppropriations(query));
  if (!read.ok) {
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={read.problem} />
        </Paper>
      </>
    );
  }
  const { items, page } = read.value;
  const redirectPage = lastPageIfPastEnd(page);
  if (redirectPage !== null) {
    redirect(hrefWith(PATH, params, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }
  const people = await resolveUserNames(items.map((item) => item.createdBy));
  const total = page.totalItems;

  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            // No datetime field here, so the zone is unused.
            timeZone="UTC"
            resultLabel={`${String(total)} ${total === 1 ? 'appropriation' : 'appropriations'}`}
            fields={[
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: 'All statuses',
                options: APPROPRIATION_STATUSES,
              },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {items.length === 0 ? (
              <EmptyState
                title="No appropriations"
                description={
                  query.status === undefined
                    ? 'After a year is closed and the AGM has met, its surplus is appropriated here.'
                    : 'No appropriations have this status.'
                }
              />
            ) : (
              <AppropriationsTable appropriations={items} people={people} />
            )}
            <TablePaginationBar page={page} />
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
