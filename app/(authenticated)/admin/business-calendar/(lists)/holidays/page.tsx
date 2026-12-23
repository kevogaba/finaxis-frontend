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
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { CalendarWindowNote } from '@/modules/administration/business-calendar/components/calendar-window-note';
import { MarketHolidayTable } from '@/modules/administration/business-calendar/components/market-holiday-table';
import {
  calendarWindowProblem,
  parseHolidayListQuery,
} from '@/modules/administration/business-calendar/business-calendar-query';
import {
  CALENDAR_VIEW,
  HOLIDAYS_NOTE,
} from '@/modules/administration/business-calendar/business-calendar-rules';
import { listHolidays } from '@/modules/administration/business-calendar/business-calendar-service';

export const metadata: Metadata = { title: 'Business calendar' };

const PATH = '/admin/business-calendar/holidays';

interface HolidaysPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function HolidaysPage({ searchParams }: HolidaysPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);

  // As the closures list: a holder of the view nowhere gets the inline state, with no read.
  if (!canAnywhere(holder, CALENDAR_VIEW)) {
    return (
      <Paper>
        <ForbiddenState />
      </Paper>
    );
  }

  const query = parseHolidayListQuery(params);
  const window = calendarWindowProblem(query.from, query.to);
  const holidays = window ? null : await load(listHolidays(query));
  if (holidays && !holidays.ok) {
    return (
      <Paper>
        {holidays.problem.code === 'forbidden' ? (
          <ForbiddenState />
        ) : (
          <ErrorState problem={holidays.problem} />
        )}
      </Paper>
    );
  }
  if (holidays?.ok) {
    const redirectPage = lastPageIfPastEnd(holidays.value.page);
    if (redirectPage !== null) {
      redirect(hrefWith(PATH, params, { page: redirectPage === 0 ? null : String(redirectPage) }));
    }
  }
  const total = holidays?.ok ? holidays.value.page.totalItems : 0;
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          // The holidays are calendar dates, so no zone applies: no organisation read for it.
          timeZone="UTC"
          resultLabel={window ? '' : `${total} ${total === 1 ? 'holiday' : 'holidays'}`}
          fields={[
            { kind: 'date', name: 'from', label: 'From' },
            { kind: 'date', name: 'to', label: 'To' },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {window && <CalendarWindowNote />}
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
  );
}
