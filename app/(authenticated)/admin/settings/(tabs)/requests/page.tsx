import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { shortId } from '@/lib/format';
import { listSettings } from '@/modules/administration/settings/settings-service';
import { SwitchRequestsTable } from '@/modules/administration/settings/switch-requests/components/switch-requests-table';
import { SWITCH_REQUEST_STATUSES } from '@/modules/administration/settings/switch-requests/switch-request-contract';
import { parseSwitchRequestListQuery } from '@/modules/administration/settings/switch-requests/switch-request-query';
import {
  guardedSwitchLabel,
  SWITCH_REQUESTS_PATH,
} from '@/modules/administration/settings/switch-requests/switch-request-rules';
import { listSwitchRequests } from '@/modules/administration/settings/switch-requests/switch-request-service';

export const metadata: Metadata = { title: 'Requests to turn a check off' };

interface SwitchRequestsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function SwitchRequestsPage({ searchParams }: SwitchRequestsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseSwitchRequestListQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  if (!canTenantWide(permissionHolder(profile), 'settings.view')) return null;

  const [requests, settings, timeZone] = await Promise.all([
    load(listSwitchRequests(query)),
    load(listSettings()),
    getOrganisationTimeZone(),
  ]);
  if (!requests.ok) {
    return (
      <Paper>
        <ErrorState problem={requests.problem} />
      </Paper>
    );
  }
  const { items, page } = requests.value;
  const last = lastPageIfPastEnd(page);
  if (last !== null) {
    redirect(hrefWith(SWITCH_REQUESTS_PATH, params, { page: last === 0 ? null : String(last) }));
  }
  const me = profile?.user_id;
  const names = await resolveUserNames(
    items.flatMap(({ requestedBy }) => (requestedBy === me ? [] : [requestedBy])),
  );
  const rows = items.map((request) => ({
    request,
    check: guardedSwitchLabel(request.setting, settings.ok ? settings.value.items : []),
    requester:
      request.requestedBy === me
        ? 'You'
        : (names.get(request.requestedBy) ?? shortId(request.requestedBy)),
  }));

  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={`${page.totalItems} ${page.totalItems === 1 ? 'request' : 'requests'}`}
          fields={[
            {
              kind: 'select',
              name: 'status',
              label: 'Status',
              allLabel: 'All statuses',
              options: SWITCH_REQUEST_STATUSES.map((status) => ({
                value: status,
                label: humanizeEnum(status),
              })),
            },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {rows.length === 0 ? (
            <EmptyState
              title="No requests"
              description={
                query.status
                  ? 'No requests have this status.'
                  : 'Nobody has asked to turn a check off.'
              }
            />
          ) : (
            <SwitchRequestsTable rows={rows} timeZone={timeZone} />
          )}
          <TablePaginationBar page={page} />
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
