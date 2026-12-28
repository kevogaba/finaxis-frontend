import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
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
import { RequestProblem } from '@/modules/members/data-requests/components/request-problem';
import { RequestTable } from '@/modules/members/data-requests/components/request-tables';
import { OVERDUE, parseDataRequestQuery } from '@/modules/members/data-requests/request-query';
import { DATA_REQUESTS_PATH } from '@/modules/members/data-requests/request-rules';
import { listDataRequests, openableMembers } from '@/modules/members/data-requests/request-service';
import { DATA_REQUEST_VIEW } from '@/modules/members/members-permissions';

export const metadata: Metadata = { title: 'Data requests' };

const EMPTY = {
  OPEN: 'No request is waiting for an answer.',
  COMPLETED: 'No request was completed yet.',
  REFUSED: 'No request was refused.',
};

export default async function DataRequestsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = toSearchParams(await searchParams);
  const query = parseDataRequestQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!canTenantWide(holder, DATA_REQUEST_VIEW)) return null; // the layout says so
  const requests = await load(listDataRequests(query));
  if (requests.ok) {
    const page = lastPageIfPastEnd(requests.value.page);
    if (page !== null) {
      redirect(hrefWith(DATA_REQUESTS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = requests.ok ? requests.value.items : [];
  const opens = await openableMembers(
    items.map(({ memberId }) => memberId),
    holder,
  );
  const total = requests.ok ? requests.value.page.totalItems : 0;
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone="UTC"
          resultLabel={requests.ok ? `${total} ${total === 1 ? 'request' : 'requests'}` : ''}
          fields={[
            {
              kind: 'select',
              name: 'status',
              label: 'Status',
              allLabel: 'Open',
              options: [
                { value: OVERDUE, label: 'Overdue' },
                { value: 'COMPLETED', label: 'Completed' },
                { value: 'REFUSED', label: 'Refused' },
              ],
            },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {!requests.ok ? (
            <RequestProblem problem={requests.problem} />
          ) : items.length === 0 ? (
            <EmptyState
              title="No requests"
              description={query.overdue ? 'No request is overdue.' : EMPTY[query.status]}
            />
          ) : (
            <RequestTable requests={items} opens={opens} />
          )}
          {requests.ok && <TablePaginationBar page={requests.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
