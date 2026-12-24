import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { BYLAW_STATUSES } from '@/modules/administration/bylaws/bylaw-contract';
import { parseBylawListQuery } from '@/modules/administration/bylaws/bylaw-query';
import { listBylawVersions } from '@/modules/administration/bylaws/bylaw-service';
import { BylawDirectoryTable } from '@/modules/administration/bylaws/components/bylaw-directory-table';

export const metadata: Metadata = { title: 'By-laws' };

const PATH = '/admin/bylaws';

interface BylawsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function BylawsPage({ searchParams }: BylawsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseBylawListQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);

  const header = (
    <PageHeader
      eyebrow="Administration"
      title="By-laws"
      description="What your institution's by-laws say about joining and leaving. A second person approves each version before it takes effect."
      actions={
        canAllTenantWide(holder, withViews(['bylaw.propose'])) ? (
          <HeaderActions
            subject="By-laws"
            primary={{ id: 'new', label: 'New version', href: `${PATH}/new` }}
          />
        ) : undefined
      }
    />
  );

  // The nav hides this page without bylaw.view; a direct visit gets the inline state, with no read.
  if (!canTenantWide(holder, 'bylaw.view')) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const versions = await load(listBylawVersions(query));
  if (!versions.ok) {
    return (
      <>
        {header}
        <Paper>
          {versions.problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            <ErrorState problem={versions.problem} />
          )}
        </Paper>
      </>
    );
  }

  const { items, page } = versions.value;
  const redirectPage = lastPageIfPastEnd(page);
  if (redirectPage !== null) {
    redirect(hrefWith(PATH, params, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            // No datetime field here, so the zone is unused: no `GET /tenant` read for it.
            timeZone="UTC"
            resultLabel={`${page.totalItems} ${page.totalItems === 1 ? 'version' : 'versions'}`}
            fields={[
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: 'All statuses',
                options: BYLAW_STATUSES.map((status) => ({
                  value: status,
                  label: humanizeEnum(status),
                })),
              },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {items.length === 0 ? (
              <EmptyState
                title="No by-laws"
                description={
                  query.status
                    ? 'No by-law versions match this filter.'
                    : 'No by-laws are recorded yet, so members have no entrance fee, notice or dormancy rule.'
                }
              />
            ) : (
              <BylawDirectoryTable versions={items} />
            )}
            <TablePaginationBar page={page} />
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
