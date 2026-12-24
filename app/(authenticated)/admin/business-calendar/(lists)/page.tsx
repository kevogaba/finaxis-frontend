import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { viewableBranchOptions, withAppliedBranch } from '@/lib/api/branch-options';
import { load } from '@/lib/api/load';
import { getBranchIndexResult, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { CalendarWindowNote } from '@/modules/administration/business-calendar/components/calendar-window-note';
import { ClosureDirectoryTable } from '@/modules/administration/business-calendar/components/closure-directory-table';
import { CLOSURE_STATUSES } from '@/modules/administration/business-calendar/business-calendar-contract';
import {
  calendarWindowProblem,
  parseClosureListQuery,
} from '@/modules/administration/business-calendar/business-calendar-query';
import {
  CALENDAR_VIEW,
  closuresCountLabel,
  CALENDAR_SCOPED_NOTE,
  sawWholeCalendar,
  scopeLabel,
} from '@/modules/administration/business-calendar/business-calendar-rules';
import { listClosures } from '@/modules/administration/business-calendar/business-calendar-service';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { shortId } from '@/lib/format';

export const metadata: Metadata = { title: 'Business calendar' };

const PATH = '/admin/business-calendar';

interface BusinessCalendarPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function BusinessCalendarPage({ searchParams }: BusinessCalendarPageProps) {
  const params = toSearchParams(await searchParams);
  // The holidays were a search parameter of this page before they had their own address.
  if (params.get('tab') === 'holidays') {
    redirect(hrefWith(`${PATH}/holidays`, params, { tab: null }));
  }
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);

  // The read is target-aware (ADR 0030): any branch-scoped holder may open it, and the list shows
  // what that holder may see. Only a holder of the view nowhere gets the inline state, with no read.
  if (!canAnywhere(holder, CALENDAR_VIEW)) {
    return (
      <Paper>
        <ForbiddenState />
      </Paper>
    );
  }

  const scoped = !sawWholeCalendar(holder);
  const query = parseClosureListQuery(params);
  const window = calendarWindowProblem(query.from, query.to);
  const closures = window ? null : await load(listClosures(query));
  if (closures && !closures.ok) {
    return (
      <Paper>
        {closures.problem.code === 'forbidden' ? (
          <ForbiddenState />
        ) : (
          <ErrorState problem={closures.problem} />
        )}
      </Paper>
    );
  }
  if (closures?.ok) {
    const redirectPage = lastPageIfPastEnd(closures.value.page);
    if (redirectPage !== null) {
      redirect(hrefWith(PATH, params, { page: redirectPage === 0 ? null : String(redirectPage) }));
    }
  }

  // Branch names for the scope column and the branch filter; proposer names for the proposer column.
  const [index, names] = await Promise.all([
    getBranchIndexResult(),
    resolveUserNames(closures?.ok ? closures.value.items.map((item) => item.proposedBy) : []),
  ]);
  const branches = index.entries;
  const branchNames = new Map([...branches].map(([id, entry]) => [id, entry.name] as const));
  const rows = (closures?.ok ? closures.value.items : []).map((closure) => ({
    closure,
    scope: scopeLabel(closure.branchId, branchNames),
    proposer: names.get(closure.proposedBy) ?? shortId(closure.proposedBy),
  }));
  const total = closures?.ok ? closures.value.page.totalItems : 0;
  const hasFilters = Boolean(query.branchId ?? query.status ?? query.from ?? query.to);
  // The applied branch is offered even when the caller's list omits it, so the filter stays visible.
  const branchOptions = withAppliedBranch(
    viewableBranchOptions(holder, CALENDAR_VIEW, branches),
    query.branchId ?? null,
  );
  const fields: ToolbarField[] = [
    { kind: 'date', name: 'from', label: 'From' },
    { kind: 'date', name: 'to', label: 'To' },
    ...(branchOptions.length > 0
      ? [
          {
            kind: 'select' as const,
            name: 'branch_id',
            label: 'Branch',
            allLabel: scoped ? 'All your branches' : 'All branches',
            options: branchOptions,
          },
        ]
      : []),
    {
      kind: 'select',
      name: 'status',
      label: 'Status',
      allLabel: 'All statuses',
      options: CLOSURE_STATUSES.map((status) => ({ value: status, label: humanizeEnum(status) })),
    },
  ];

  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone="UTC"
          resultLabel={window ? '' : closuresCountLabel(total, scoped)}
          fields={fields}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {window && <CalendarWindowNote />}
          {index.capped && branchOptions.length > 0 && !window && (
            <Box sx={{ px: 4, py: 3 }}>
              <Alert severity="info" role="note">
                Only the first 500 branches are listed in the Branch filter.
              </Alert>
            </Box>
          )}
          {scoped && !window && (
            <Box sx={{ px: 4, py: 3 }}>
              <Alert severity="info" role="note">
                {CALENDAR_SCOPED_NOTE}
              </Alert>
            </Box>
          )}
          {window ? null : rows.length === 0 ? (
            <EmptyState
              title={scoped ? 'No closures you can view' : 'No closures'}
              description={
                hasFilters
                  ? 'No closures match these filters.'
                  : 'No closure is proposed for your institution or its branches.'
              }
            />
          ) : (
            <ClosureDirectoryTable rows={rows} />
          )}
          {closures?.ok && !window && <TablePaginationBar page={closures.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
