import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Box from '@mui/material/Box';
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
import { holdsAccountingCode } from '@/modules/accounting/accounting-permissions';
import { canCreateFiscalYear } from '@/modules/accounting/fiscal/fiscal-rules';
import { parseYearsQuery } from '@/modules/accounting/fiscal/fiscal-query';
import { isPageInvalid } from '@/modules/accounting/fiscal/fiscal-service';
import { listFiscalYears } from '@/modules/accounting/fiscal/fiscal-service';
import { FiscalYearsTable } from '@/modules/accounting/fiscal/components/fiscal-years-table';

export const metadata: Metadata = { title: 'Fiscal calendar' };

const PATH = '/accounting/fiscal';

interface FiscalYearsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * The fiscal years, newest first, one offset page at a time (`/accounting/fiscal`). The layout has
 * already gated the workspace; this page holds the `fiscal_period.view` read itself.
 */
export default async function FiscalYearsPage({ searchParams }: FiscalYearsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseYearsQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const mayCreate = canCreateFiscalYear(holder);

  const header = (
    <PageHeader
      eyebrow={accountingWorkspace.name}
      title="Fiscal calendar"
      description="Every fiscal year, newest first, with its periods and status."
      actions={
        mayCreate ? (
          <Button
            component={NextLink}
            href={`${PATH}/new`}
            variant="contained"
            startIcon={<AddOutlined />}
          >
            New fiscal year
          </Button>
        ) : undefined
      }
    />
  );

  if (!holdsAccountingCode(holder, 'fiscal_period.view')) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const years = await load(listFiscalYears(query));
  if (!years.ok) {
    // A hand-edited page the backend refuses goes back to the first page, never to an error page.
    if (isPageInvalid(years.problem.code) && params.has('page')) {
      redirect(hrefWith(PATH, params, { page: null }));
    }
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={years.problem} />
        </Paper>
      </>
    );
  }

  const redirectPage = lastPageIfPastEnd(years.value.page);
  if (redirectPage !== null) {
    redirect(hrefWith(PATH, params, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  const total = years.value.page.totalItems;
  const noYearsAtAll = years.value.items.length === 0 && total === 0;

  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          {/* No filter: the platform's year list takes only page and size (R6). */}
          <ListToolbar
            timeZone="UTC"
            resultLabel={`${total} ${total === 1 ? 'fiscal year' : 'fiscal years'}`}
            fields={[]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {years.value.items.length > 0 && <FiscalYearsTable years={years.value.items} />}
            {noYearsAtAll && (
              <Box sx={{ display: 'grid', justifyItems: 'center' }}>
                <EmptyState
                  title="No fiscal years yet"
                  description="Create the first fiscal year to start the calendar."
                />
                {mayCreate && (
                  <Button
                    component={NextLink}
                    href={`${PATH}/new`}
                    variant="contained"
                    startIcon={<AddOutlined />}
                    sx={{ mb: 6 }}
                  >
                    New fiscal year
                  </Button>
                )}
              </Box>
            )}
            {!noYearsAtAll && <TablePaginationBar page={years.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
