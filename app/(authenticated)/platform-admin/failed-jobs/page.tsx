import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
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
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { FailedJobTable } from '@/modules/platform-administration/failed-jobs/components/failed-job-table';
import { canRerunJobs } from '@/modules/platform-administration/failed-jobs/failed-job-rules';
import { listFailedJobs } from '@/modules/platform-administration/failed-jobs/failed-job-service';

export const metadata: Metadata = { title: 'Failed jobs' };

const PATH = '/platform-admin/failed-jobs';

interface FailedJobsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function FailedJobsPage({ searchParams }: FailedJobsPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);

  const header = (
    <PageHeader
      eyebrow="Platform administration"
      title="Failed jobs"
      description="Background work that has run out of retries, across all institutions. Fix the cause, then run it again."
    />
  );

  // The platform checks the view tenant-wide on every route, so a caller without it gets no read.
  const jobs = canTenantWide(holder, 'background_job.view')
    ? await load(listFailedJobs(params))
    : null;
  if (!jobs?.ok) {
    return (
      <>
        {header}
        <Paper>
          {jobs === null || jobs.problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            <ErrorState problem={jobs.problem} />
          )}
        </Paper>
      </>
    );
  }

  const { items, page } = jobs.value;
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
            timeZone="UTC"
            resultLabel={`${page.totalItems} failed ${page.totalItems === 1 ? 'job' : 'jobs'}`}
            fields={[]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {items.length === 0 ? (
              <EmptyState
                title="No failed jobs"
                description="Every background job has finished, or still has retries left."
              />
            ) : (
              <FailedJobTable
                jobs={items}
                canRerun={canRerunJobs(holder)}
                contextOrganisationId={resolved?.context.organization.id}
              />
            )}
            <TablePaginationBar page={page} />
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
