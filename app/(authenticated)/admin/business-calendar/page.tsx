import type { Metadata } from 'next';
import type { ReactNode } from 'react';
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
import { PageHeader } from '@/components/shell/page-header';
import Button from '@mui/material/Button';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { getBranchIndexResult, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { BusinessCalendarTabs } from '@/modules/administration/business-calendar/components/business-calendar-tabs';
import { ClosureDirectoryTable } from '@/modules/administration/business-calendar/components/closure-directory-table';
import { MarketHolidayTable } from '@/modules/administration/business-calendar/components/market-holiday-table';
import { CLOSURE_STATUSES } from '@/modules/administration/business-calendar/business-calendar-contract';
import { PROPOSE_CODE } from '@/modules/administration/business-calendar/business-calendar-decision-rules';
import {
  calendarWindowProblem,
  parseCalendarTab,
  parseClosureListQuery,
  parseHolidayListQuery,
} from '@/modules/administration/business-calendar/business-calendar-query';
import {
  CALENDAR_VIEW,
  calendarBranchOptions,
  closuresCountLabel,
  withAppliedBranch,
  HOLIDAYS_NOTE,
  CALENDAR_SCOPED_NOTE,
  holdsProposeAtBranch,
  proposalScope,
  sawWholeCalendar,
  scopeLabel,
} from '@/modules/administration/business-calendar/business-calendar-rules';
import {
  listClosures,
  listHolidays,
} from '@/modules/administration/business-calendar/business-calendar-service';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { shortId } from '@/lib/format';

export const metadata: Metadata = { title: 'Business calendar' };

const PATH = '/admin/business-calendar';

interface BusinessCalendarPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function BusinessCalendarPage({ searchParams }: BusinessCalendarPageProps) {
  const params = toSearchParams(await searchParams);
  const tab = parseCalendarTab(params);
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);

  const header = (actions?: ReactNode) => (
    <PageHeader
      eyebrow="Administration"
      title="Business calendar"
      description="The public holidays of your market, and the closures of your institution and its branches. A second person decides each closure."
      actions={actions}
    />
  );

  // The read is target-aware (ADR 0030): any branch-scoped holder may open it, and the list shows
  // what that holder may see. Only a holder of the view nowhere gets the inline state, with no read.
  if (!canAnywhere(holder, CALENDAR_VIEW)) {
    return (
      <>
        {header()}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const scoped = !sawWholeCalendar(holder);
  const tabs = (
    <Box sx={{ px: 4, pt: 2 }}>
      <BusinessCalendarTabs
        active={tab}
        closuresHref={PATH}
        holidaysHref={`${PATH}?tab=holidays`}
      />
    </Box>
  );

  if (tab === 'holidays') {
    const query = parseHolidayListQuery(params);
    const window = calendarWindowProblem(query.from, query.to);
    const holidays = window ? null : await load(listHolidays(query));
    if (holidays && !holidays.ok) {
      return (
        <>
          {header()}
          <Paper>
            {tabs}
            {holidays.problem.code === 'forbidden' ? (
              <ForbiddenState />
            ) : (
              <ErrorState problem={holidays.problem} />
            )}
          </Paper>
        </>
      );
    }
    if (holidays?.ok) {
      const redirectPage = lastPageIfPastEnd(holidays.value.page);
      if (redirectPage !== null) {
        redirect(
          hrefWith(PATH, params, { page: redirectPage === 0 ? null : String(redirectPage) }),
        );
      }
    }
    const total = holidays?.ok ? holidays.value.page.totalItems : 0;
    return (
      <>
        {header()}
        <ListNavigationProvider>
          <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
            {tabs}
            <ListToolbar
              // The holidays are calendar dates, so no zone applies: no organisation read for it.
              timeZone="UTC"
              // "Clear filters" stays on this tab (the bare path is the closures list).
              clearQuery="tab=holidays"
              resultLabel={window ? '' : `${total} ${total === 1 ? 'holiday' : 'holidays'}`}
              fields={[
                { kind: 'date', name: 'from', label: 'From' },
                { kind: 'date', name: 'to', label: 'To' },
              ]}
            />
            <ListNavigationProgress />
            <ListBusyRegion>
              {window && <WindowNote />}
              {holidays?.ok && !window && holidays.value.items.length === 0 && (
                <EmptyState
                  title="No public holidays"
                  description="No public holiday is recorded for this window."
                />
              )}
              {holidays?.ok && !window && holidays.value.items.length > 0 && (
                <>
                  <Box sx={{ px: 4, py: 3 }}>
                    <Alert severity="info" role="note">
                      {HOLIDAYS_NOTE}
                    </Alert>
                  </Box>
                  <MarketHolidayTable holidays={holidays.value.items} />
                </>
              )}
              {holidays?.ok && !window && <TablePaginationBar page={holidays.value.page} />}
            </ListBusyRegion>
          </Paper>
        </ListNavigationProvider>
      </>
    );
  }

  const query = parseClosureListQuery(params);
  const window = calendarWindowProblem(query.from, query.to);
  const closures = window ? null : await load(listClosures(query));
  if (closures && !closures.ok) {
    return (
      <>
        {header()}
        <Paper>
          {tabs}
          {closures.problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            <ErrorState problem={closures.problem} />
          )}
        </Paper>
      </>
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
    calendarBranchOptions(holder, branches),
    query.branchId ?? null,
  );
  const scope = proposalScope(holder, branches, index.capped);
  // A branch-scoped proposer at All branches still sees the button: its form says to select a branch.
  const selectBranchFirst =
    !scope.whole && !resolved?.context.branch && holdsProposeAtBranch(holder);
  const canPropose =
    canAnywhere(holder, PROPOSE_CODE) &&
    (scope.whole || scope.branches.length > 0 || selectBranchFirst);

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

  const newClosure = canPropose ? (
    <Button component={NextLink} href={`${PATH}/closures/new`} variant="contained">
      New closure
    </Button>
  ) : undefined;

  return (
    <>
      {header(newClosure)}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          {tabs}
          <ListToolbar
            timeZone="UTC"
            resultLabel={window ? '' : closuresCountLabel(total, scoped)}
            fields={fields}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {window && <WindowNote />}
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
    </>
  );
}

/** The window's end falls before its start: the platform would refuse it (400), so it is said here. */
function WindowNote() {
  return (
    <Box sx={{ px: 4, py: 3 }}>
      <Alert severity="error">The end date falls before the start date.</Alert>
    </Box>
  );
}
