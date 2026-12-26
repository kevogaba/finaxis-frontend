import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, canTenantWide, permissionHolder } from '@/auth/permissions';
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
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readPeople } from '@/modules/members/changes/change-people';
import { CHANGE_STATUS_LABELS } from '@/modules/members/changes/change-rules';
import { MEMBER_VIEW } from '@/modules/members/members-permissions';
import { countLabel, SCOPED_MEMBERS_NOTE } from '@/modules/members/register/member-rules';
import { StatusQueueTable } from '@/modules/members/status/components/status-tables';
import {
  parseStatusQuery,
  STATUS_KINDS,
  STATUS_QUEUE_PATH,
  STATUS_REQUEST_STATUSES,
} from '@/modules/members/status/status-query';
import { statusKindLabel } from '@/modules/members/status/status-rules';
import { listQueuedStatusRequests } from '@/modules/members/status/status-service';

export const metadata: Metadata = { title: 'Member status changes' };

const EMPTY = {
  PENDING: 'No status change is waiting for a decision.',
  APPROVED: 'No status change was approved yet.',
  REJECTED: 'No status change was rejected.',
  WITHDRAWN: 'No status change was withdrawn.',
};

/** Who is asked to be suspended, and back, those that wait for a second person first. */
export default async function MemberStatusChangesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = toSearchParams(await searchParams);
  const query = parseStatusQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  // The layout says so; this keeps the page from calling the platform.
  if (!canAnywhere(holder, MEMBER_VIEW)) return null;
  const [requests, timeZone] = await Promise.all([
    load(listQueuedStatusRequests(query)),
    getOrganisationTimeZone(),
  ]);
  if (requests.ok) {
    const page = lastPageIfPastEnd(requests.value.page);
    if (page !== null) {
      redirect(hrefWith(STATUS_QUEUE_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = requests.ok ? requests.value.items : [];
  const person = await readPeople(
    items.map(({ requestedBy }) => requestedBy),
    profile,
  );
  const scoped = !canTenantWide(holder, MEMBER_VIEW);
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={
            requests.ok
              ? countLabel(
                  requests.value.page.totalItems,
                  { one: 'request', many: 'requests' },
                  scoped,
                )
              : ''
          }
          fields={[
            {
              kind: 'select',
              name: 'status',
              label: 'Status',
              allLabel: CHANGE_STATUS_LABELS.PENDING,
              options: STATUS_REQUEST_STATUSES.filter((status) => status !== 'PENDING').map(
                (status) => ({
                  value: status,
                  label: CHANGE_STATUS_LABELS[status],
                }),
              ),
            },
            {
              kind: 'select',
              name: 'kind',
              label: 'What is asked',
              allLabel: 'Anything',
              options: STATUS_KINDS.map((kind) => ({
                value: kind,
                label: statusKindLabel(kind),
              })),
            },
          ]}
        />
        <ListNavigationProgress />
        {scoped && (
          <Box sx={{ px: 4, pt: 3 }}>
            <Alert severity="info">{SCOPED_MEMBERS_NOTE}</Alert>
          </Box>
        )}
        <ListBusyRegion>
          {!requests.ok ? (
            <ErrorState problem={requests.problem} />
          ) : items.length === 0 ? (
            <EmptyState title="No status changes" description={EMPTY[query.status]} />
          ) : (
            <StatusQueueTable requests={items} person={person} timeZone={timeZone} />
          )}
          {requests.ok && <TablePaginationBar page={requests.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
