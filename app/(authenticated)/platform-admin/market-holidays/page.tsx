import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAllTenantWide, canTenantWide, permissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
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
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { MARKET_HOLIDAY_STATUSES } from '@/modules/platform-administration/market-holidays/market-holiday-contract';
import { MarketHolidayTable } from '@/modules/platform-administration/market-holidays/components/market-holiday-table';
import { canManageMarketHolidays } from '@/modules/platform-administration/market-holidays/market-holiday-rules';
import { listMarketHolidays } from '@/modules/platform-administration/market-holidays/market-holiday-service';
import {
  holidayWindowProblem,
  parseMarketHolidayQuery,
} from '@/modules/platform-administration/market-holidays/market-holiday-query';
import { countryOptions } from '@/modules/platform-administration/tenants/tenant-rules';
import { humanizeEnum } from '@/components/data-display/status-chip';

export const metadata: Metadata = { title: 'Market holidays' };

const PATH = '/platform-admin/market-holidays';
const VIEW = 'business_calendar.view';

interface MarketHolidaysPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function MarketHolidaysPage({ searchParams }: MarketHolidaysPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const contextOrganisationId = resolved?.context.organization.id;
  const canManage = canManageMarketHolidays(holder);

  const header = (actions?: ReactNode) => (
    <PageHeader
      eyebrow="Platform administration"
      title="Market holidays"
      description="The public holidays of each market. A holiday applies at once to every institution in the market; a holiday whose date the market has reached is kept, but cannot be cancelled."
      actions={actions}
    />
  );

  // The platform checks the view tenant-wide on every route, so a caller without it gets no read.
  if (!canTenantWide(holder, VIEW)) {
    return (
      <>
        {header()}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const addButton = canAllTenantWide(holder, withViews(['market_holiday.manage'])) ? (
    <Button component={NextLink} href={`${PATH}/new`} variant="contained">
      Add holiday
    </Button>
  ) : null;

  const query = parseMarketHolidayQuery(params);
  const window = holidayWindowProblem(query.from, query.to);
  const holidays = window ? null : await load(listMarketHolidays(query));
  if (holidays && !holidays.ok) {
    return (
      <>
        {header(addButton)}
        <Paper>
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
      redirect(hrefWith(PATH, params, { page: redirectPage === 0 ? null : String(redirectPage) }));
    }
  }

  const total = holidays?.ok ? holidays.value.page.totalItems : 0;
  const fields: ToolbarField[] = [
    {
      kind: 'select',
      name: 'market_code',
      label: 'Market',
      allLabel: 'All markets',
      options: countryOptions().map((option) => ({ value: option.value, label: option.label })),
    },
    {
      kind: 'select',
      name: 'status',
      label: 'Status',
      allLabel: 'All statuses',
      options: MARKET_HOLIDAY_STATUSES.map((status) => ({
        value: status,
        label: humanizeEnum(status),
      })),
    },
    { kind: 'date', name: 'from', label: 'From' },
    { kind: 'date', name: 'to', label: 'To' },
  ];

  return (
    <>
      {header(addButton)}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            // Holiday dates are calendar days, so no zone applies.
            timeZone="UTC"
            resultLabel={window ? '' : `${total} ${total === 1 ? 'holiday' : 'holidays'}`}
            fields={fields}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {window && (
              <Box sx={{ px: 4, py: 3 }}>
                <Alert severity="error">The end date falls before the start date.</Alert>
              </Box>
            )}
            {holidays?.ok && !window && holidays.value.items.length === 0 && (
              <EmptyState
                title="No market holidays"
                description="No holiday is recorded for these filters."
              />
            )}
            {holidays?.ok && !window && holidays.value.items.length > 0 && (
              <MarketHolidayTable
                holidays={holidays.value.items}
                canManage={canManage}
                contextOrganisationId={contextOrganisationId}
              />
            )}
            {holidays?.ok && !window && <TablePaginationBar page={holidays.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
