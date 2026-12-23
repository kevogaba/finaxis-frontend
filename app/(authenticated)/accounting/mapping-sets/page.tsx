import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import AddOutlined from '@mui/icons-material/AddOutlined';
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
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { MappingSetsTable } from '@/modules/accounting/mapping-sets/components/mapping-sets-table';
import { parseMappingSetsQuery } from '@/modules/accounting/mapping-sets/mapping-query';
import {
  canProposeMappingSet,
  canReadMappingSets,
} from '@/modules/accounting/mapping-sets/mapping-rules';
import { listMappingSets } from '@/modules/accounting/mapping-sets/mapping-service';
import { MAPPING_SET_STATUSES } from '@/modules/accounting/reference-data';

export const metadata: Metadata = { title: 'Account mapping sets' };

const PATH = '/accounting/mapping-sets';

interface MappingSetsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The account mapping sets, by code, one offset page at a time (`/accounting/mapping-sets`). */
export default async function MappingSetsPage({ searchParams }: MappingSetsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseMappingSetsQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);

  const header = (
    <PageHeader
      eyebrow={accountingWorkspace.name}
      title="Account mapping sets"
      description="A mapping set says which account plays each role, such as loan principal or interest income. A posting rule can then name the role instead of an account."
      actions={
        canProposeMappingSet(holder) ? (
          <Button
            component={NextLink}
            href={`${PATH}/new`}
            variant="contained"
            startIcon={<AddOutlined />}
          >
            New mapping set
          </Button>
        ) : undefined
      }
    />
  );

  if (!canReadMappingSets(holder)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const sets = await load(listMappingSets(query));
  if (!sets.ok) {
    // A hand-edited page the platform refuses goes back to the first page.
    if (sets.problem.code === 'accounting.history_page_invalid' && params.has('page')) {
      redirect(hrefWith(PATH, params, { page: null }));
    }
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={sets.problem} />
        </Paper>
      </>
    );
  }
  const redirectPage = lastPageIfPastEnd(sets.value.page);
  if (redirectPage !== null) {
    redirect(hrefWith(PATH, params, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  const { items, page } = sets.value;
  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone="UTC"
            resultLabel={`${page.totalItems} ${page.totalItems === 1 ? 'mapping set' : 'mapping sets'}`}
            fields={[
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: 'All statuses',
                options: MAPPING_SET_STATUSES,
              },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {items.length > 0 ? (
              <MappingSetsTable sets={items} />
            ) : query.status === null ? (
              <EmptyState
                title="No mapping sets yet"
                description="Create a set to say which account plays each role."
              />
            ) : (
              <EmptyState
                title="No mapping sets with this status"
                description="Choose another status, or show all of them."
              />
            )}
            {page.totalItems > 0 && <TablePaginationBar page={page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
