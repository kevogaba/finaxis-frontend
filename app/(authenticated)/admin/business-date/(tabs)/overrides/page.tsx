import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { OverrideTable } from '@/modules/administration/business-date/components/override-table';
import { OVERRIDE_STATUSES } from '@/modules/administration/business-date/override-contract';
import {
  OVERRIDE_LABELS,
  OVERRIDES_PATH,
} from '@/modules/administration/business-date/override-rules';
import { listOverrides } from '@/modules/administration/business-date/override-service';

export const metadata: Metadata = { title: 'Requests to end a day anyway' };

interface OverridesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Every request to end a day with things unfinished, the newest day first. */
export default async function OverridesPage({ searchParams }: OverridesPageProps) {
  const params = toSearchParams(await searchParams);
  const status = OVERRIDE_STATUSES.find((value) => value === params.get('status'));
  const [overrides, timeZone] = await Promise.all([
    load(listOverrides({ status, ...parsePaging(params, 20) })),
    getOrganisationTimeZone(),
  ]);
  if (overrides.ok) {
    const page = lastPageIfPastEnd(overrides.value.page);
    if (page !== null) {
      redirect(hrefWith(OVERRIDES_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = overrides.ok ? overrides.value.items : [];
  const total = overrides.ok ? overrides.value.page.totalItems : 0;
  const names = await resolveUserNames(items.map(({ proposedBy }) => proposedBy));
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={
            overrides.ok ? `${String(total)} ${total === 1 ? 'request' : 'requests'}` : ''
          }
          fields={[
            {
              kind: 'select',
              name: 'status',
              label: 'Status',
              allLabel: 'All statuses',
              options: OVERRIDE_STATUSES.map((value) => ({
                value,
                label: OVERRIDE_LABELS[value],
              })),
            },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {!overrides.ok ? (
            <ErrorState problem={overrides.problem} />
          ) : items.length === 0 ? (
            <EmptyState
              title="No requests"
              description={
                status === undefined
                  ? 'Nobody has asked to end a day with things unfinished.'
                  : 'No requests match this status.'
              }
            />
          ) : (
            <OverrideTable overrides={items} names={names} timeZone={timeZone} />
          )}
          {overrides.ok && <TablePaginationBar page={overrides.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
