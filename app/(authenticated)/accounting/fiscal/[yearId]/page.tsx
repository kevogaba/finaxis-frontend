import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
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
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate } from '@/lib/format';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { holdsAccountingCode } from '@/modules/accounting/accounting-permissions';
import { FISCAL_PERIOD_STATUSES } from '@/modules/accounting/reference-data';
import { parsePeriodsQuery } from '@/modules/accounting/fiscal/fiscal-query';
import { canAddPeriod, yearEndState } from '@/modules/accounting/fiscal/fiscal-rules';
import {
  getClosePreview,
  getFiscalYear,
  isFiscalNotFound,
  isPageInvalid,
  listFiscalPeriods,
} from '@/modules/accounting/fiscal/fiscal-service';
import { FiscalPeriodsTable } from '@/modules/accounting/fiscal/components/fiscal-periods-table';
import {
  YearEndClosed,
  YearEndPreview,
} from '@/modules/accounting/fiscal/components/year-end-card';
import { SectionCard } from '@/components/data-display/section-card';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { canReadReports } from '@/modules/accounting/reports/report-rules';
import { FiscalYearStatusChip } from '@/modules/accounting/fiscal/components/fiscal-year-status-chip';

export const metadata: Metadata = { title: 'Fiscal year record' };

const EYEBROW = `${accountingWorkspace.name} · Fiscal year`;

interface FiscalYearPageProps {
  params: Promise<{ yearId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * A fiscal year and its periods (`/accounting/fiscal/[yearId]`): a hero with the derived status
 * and Add period, the day and status summary, then the periods one offset page at a time.
 */
export default async function FiscalYearPage({ params, searchParams }: FiscalYearPageProps) {
  const { yearId } = await params;
  if (!UUID_PATTERN.test(yearId)) notFound();

  const search = toSearchParams(await searchParams);
  const query = parsePeriodsQuery(search);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const path = `/accounting/fiscal/${yearId}`;

  if (!holdsAccountingCode(holder, 'fiscal_period.view')) {
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Fiscal year" />
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [year, periods] = await Promise.all([
    load(getFiscalYear(yearId)),
    load(listFiscalPeriods({ fiscalYearId: yearId, ...query })),
  ]);
  if (!year.ok) {
    if (isFiscalNotFound(year.problem.code)) notFound();
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Fiscal year" />
        <Paper>
          <ErrorState problem={year.problem} />
        </Paper>
      </>
    );
  }

  if (!periods.ok) {
    // A hand-edited page or filter the backend refuses goes back to the first page of the year.
    if (isPageInvalid(periods.problem.code) && search.has('page')) {
      redirect(hrefWith(path, search, { page: null }));
    }
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Fiscal year" />
        <Paper>
          <ErrorState problem={periods.problem} />
        </Paper>
      </>
    );
  }

  const redirectPage = lastPageIfPastEnd(periods.value.page);
  if (redirectPage !== null) {
    redirect(hrefWith(path, search, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  const record = year.value;
  const yearEnd = yearEndState(record.status);
  const preview = yearEnd === 'preview' ? await load(getClosePreview(yearId)) : null;
  const branchNames =
    preview?.ok && selected.kind === 'resolved'
      ? await resolveBranchNames(
          preview.value.scopes.flatMap((scope) =>
            scope.branchId === null ? [] : [scope.branchId],
          ),
          selected.profile,
        )
      : new Map<string, string>();
  const addPeriod = canAddPeriod(holder, record);
  const statusCounts = record.status.periodsByStatus;
  const summary: DescriptionItem[] = [
    { label: 'Periods', value: String(record.status.periodCount) },
    {
      label: 'Days covered',
      value: `${record.status.coveredDays} of ${record.status.yearDays}`,
    },
    ...FISCAL_PERIOD_STATUSES.map((entry) => ({
      label: entry.label,
      value: String(statusCounts[entry.value] ?? 0),
    })),
  ];
  const total = periods.value.page.totalItems;
  const filtered = query.status !== null;

  return (
    <>
      <RecordHero
        back={{ href: '/accounting/fiscal', label: 'Back to fiscal calendar' }}
        avatar={{ kind: 'icon', icon: <CalendarMonthOutlined /> }}
        eyebrow={EYEBROW}
        title={record.name}
        subtitle={`${record.code} · ${formatBusinessDate(record.startDate, 'short')} – ${formatBusinessDate(record.endDate, 'short')}`}
        status={<FiscalYearStatusChip status={record.status} />}
        actions={
          <HeaderActions
            subject={record.name}
            primary={
              addPeriod
                ? { id: 'add-period', label: 'Add period', href: `${path}/periods/new` }
                : null
            }
          />
        }
      />
      <PageStack>
        <SectionCard title="Details">
          <DescriptionList items={summary} columns={2} />
        </SectionCard>
        {yearEnd !== 'hidden' && (
          <>
            {yearEnd === 'closed' && (
              <YearEndClosed
                endDate={record.endDate}
                canReadJournals={holdsAccountingCode(holder, 'journal.view')}
                canReadReports={canReadReports(holder)}
              />
            )}
            {preview !== null &&
              (preview.ok ? (
                <YearEndPreview
                  preview={preview.value}
                  branchNames={branchNames}
                  canViewChart={holdsAccountingCode(holder, 'gl_account.view')}
                />
              ) : (
                <SectionCard title="Year-end close">
                  <ErrorState problem={preview.problem} />
                </SectionCard>
              ))}
          </>
        )}
        <ListNavigationProvider>
          <SectionCard title="Periods">
            <ListToolbar
              timeZone="UTC"
              resultLabel={`${total} ${total === 1 ? 'period' : 'periods'}`}
              fields={[
                {
                  kind: 'select',
                  name: 'status',
                  label: 'Status',
                  allLabel: 'All statuses',
                  options: FISCAL_PERIOD_STATUSES.map((entry) => ({
                    value: entry.value,
                    label: entry.label,
                  })),
                },
              ]}
            />
            <ListNavigationProgress />
            <ListBusyRegion>
              {periods.value.items.length > 0 && (
                <FiscalPeriodsTable periods={periods.value.items} />
              )}
              {periods.value.items.length === 0 && (
                <Box sx={{ display: 'grid', justifyItems: 'center' }}>
                  <EmptyState
                    title={
                      filtered ? 'No periods match this filter.' : 'This year has no periods yet.'
                    }
                    description={
                      filtered
                        ? 'Clear the filter to see every period.'
                        : 'Add the first period to start dividing the year.'
                    }
                    action={
                      !filtered && addPeriod ? (
                        <Button
                          component={NextLink}
                          href={`${path}/periods/new`}
                          variant="outlined"
                        >
                          Add the first period
                        </Button>
                      ) : undefined
                    }
                  />
                </Box>
              )}
              {periods.value.items.length > 0 && <TablePaginationBar page={periods.value.page} />}
            </ListBusyRegion>
          </SectionCard>
        </ListNavigationProvider>
      </PageStack>
    </>
  );
}
