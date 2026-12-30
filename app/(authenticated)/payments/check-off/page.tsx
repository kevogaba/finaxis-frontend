import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { shortId } from '@/lib/format';
import { CycleTable } from '@/modules/payments/check-off/components/cycle-table';
import { CYCLE_STATUSES } from '@/modules/payments/check-off/cycle-contract';
import { parseCycleQuery } from '@/modules/payments/check-off/cycle-query';
import {
  CHECK_OFF_PATH,
  CYCLE_STATUS_LABELS,
  NEW_CYCLE_PATH,
  startsMonths,
} from '@/modules/payments/check-off/cycle-rules';
import { employerFilter, listCycles } from '@/modules/payments/check-off/cycle-service';
import { paymentsWorkspace } from '@/modules/payments/payments-module';
import { viewsCheckOff } from '@/modules/payments/payments-permissions';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { employerNames } from '@/modules/payments/receipts/receipt-service';

export const metadata: Metadata = { title: 'Check-off' };

interface CheckOffPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Each employer's months: what it was asked to deduct, and how far that is. */
export default async function CheckOffPage({ searchParams }: CheckOffPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseCycleQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!viewsCheckOff(holder)) {
    return <PaymentsProblem section="Check-off" title="Check-off" problem={null} />;
  }
  const [cycles, employers, timeZone] = await Promise.all([
    load(listCycles(query)),
    employerFilter(holder, query.employerId),
    getOrganisationTimeZone(),
  ]);
  if (cycles.ok) {
    const page = lastPageIfPastEnd(cycles.value.page);
    if (page !== null) {
      redirect(hrefWith(CHECK_OFF_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = cycles.ok ? cycles.value.items : [];
  const total = cycles.ok ? cycles.value.page.totalItems : 0;
  const names = await employerNames(
    items.map(({ employerId }) => employerId),
    holder,
  );
  const fields: ToolbarField[] = [
    ...(employers.options.length > 0
      ? [
          {
            kind: 'select' as const,
            name: 'employer_id',
            label: 'Employer',
            allLabel: employers.capped ? 'All employers (500 listed)' : 'All employers',
            options: employers.options,
          },
        ]
      : []),
    {
      kind: 'select',
      name: 'status',
      label: 'Status',
      allLabel: 'All statuses',
      options: CYCLE_STATUSES.map((value) => ({ value, label: CYCLE_STATUS_LABELS[value] })),
    },
  ];
  return (
    <>
      <PageHeader
        eyebrow={paymentsWorkspace.name}
        title="Check-off"
        description="What each employer is asked to deduct from its staff for a month."
        actions={
          startsMonths(holder) && (
            <HeaderActions
              subject="check-off"
              primary={{ id: 'start', label: 'Start a month', href: NEW_CYCLE_PATH }}
            />
          )
        }
      />
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={timeZone}
            resultLabel={cycles.ok ? `${String(total)} ${total === 1 ? 'month' : 'months'}` : ''}
            fields={fields}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {!cycles.ok ? (
              <ErrorState problem={cycles.problem} />
            ) : items.length === 0 ? (
              <EmptyState
                title="No months"
                description={
                  query.employerId !== undefined || query.status !== undefined
                    ? 'No months match these filters.'
                    : 'Start a month to make the first list for an employer.'
                }
              />
            ) : (
              <CycleTable
                cycles={items}
                employerName={(id) => names.get(id) ?? `Employer ${shortId(id)}`}
              />
            )}
            {cycles.ok && <TablePaginationBar page={cycles.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
