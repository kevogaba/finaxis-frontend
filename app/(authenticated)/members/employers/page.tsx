import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, permissionHolder } from '@/auth/permissions';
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
import { EmployerTable } from '@/modules/members/employers/components/employer-table';
import { EMPLOYER_STATUSES } from '@/modules/members/employers/employer-contract';
import {
  EMPLOYER_SEARCH_MAX,
  parseEmployerQuery,
} from '@/modules/members/employers/employer-query';
import { EMPLOYERS_PATH, managesEmployers } from '@/modules/members/employers/employer-rules';
import { listEmployers } from '@/modules/members/employers/employer-service';
import { membersWorkspace } from '@/modules/members/members-module';
import { EMPLOYER_VIEW } from '@/modules/members/members-permissions';

export const metadata: Metadata = { title: 'Employers' };

interface EmployersPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The institution's employers. An employer has no branch, so the view held at one branch reads
 * them all. */
export default async function EmployersPage({ searchParams }: EmployersPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseEmployerQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const header = (
    <PageHeader
      eyebrow={membersWorkspace.name}
      title="Employers"
      description="The employers your members work for. A second person approves each one, and every change to it."
      actions={
        managesEmployers(holder) ? (
          <HeaderActions
            subject="employers"
            primary={{
              id: 'register',
              label: 'Register employer',
              href: `${EMPLOYERS_PATH}/new`,
            }}
          />
        ) : undefined
      }
    />
  );
  if (!canAnywhere(holder, EMPLOYER_VIEW)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const employers = await load(listEmployers(query));
  if (employers.ok) {
    const page = lastPageIfPastEnd(employers.value.page);
    if (page !== null) {
      redirect(hrefWith(EMPLOYERS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const total = employers.ok ? employers.value.page.totalItems : 0;
  const filtered = Boolean(query.q ?? query.status ?? query.pending);
  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone="UTC"
            resultLabel={employers.ok ? `${total} ${total === 1 ? 'employer' : 'employers'}` : ''}
            fields={[
              {
                kind: 'search',
                name: 'q',
                label: 'Search',
                placeholder: 'Name or code',
                maxLength: EMPLOYER_SEARCH_MAX,
              },
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: 'All statuses',
                options: EMPLOYER_STATUSES.map((status) => ({
                  value: status,
                  label: humanizeEnum(status),
                })),
              },
              {
                kind: 'select',
                name: 'pending',
                label: 'Approval',
                allLabel: 'Any',
                options: [{ value: 'true', label: 'Waiting for approval' }],
              },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {!employers.ok ? (
              <ErrorState problem={employers.problem} />
            ) : employers.value.items.length === 0 ? (
              <EmptyState
                title="No employers"
                description={
                  filtered ? 'No employers match these filters.' : 'No employer is registered yet.'
                }
              />
            ) : (
              <EmployerTable employers={employers.value.items} />
            )}
            {employers.ok && <TablePaginationBar page={employers.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
