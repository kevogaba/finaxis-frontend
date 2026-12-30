import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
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
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { RECEIPT_VIEW, viewsReceipts } from '@/modules/payments/payments-permissions';
import { UndoTable } from '@/modules/payments/undoing/components/undo-table';
import { UNDO_STATUSES } from '@/modules/payments/undoing/undo-contract';
import { parseUndoQuery } from '@/modules/payments/undoing/undo-query';
import {
  SCOPED_UNDO_NOTE,
  UNDO_LABELS,
  UNDO_REQUESTS_PATH,
} from '@/modules/payments/undoing/undo-rules';
import { listUndoRequests, receiptsAskedAbout } from '@/modules/payments/undoing/undo-service';

export const metadata: Metadata = { title: 'Undo requests' };

interface UndoRequestsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The receipts somebody asked to undo, at the branches the reader may view. */
export default async function UndoRequestsPage({ searchParams }: UndoRequestsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseUndoQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  // The section's layout says so to a reader without them.
  if (!viewsReceipts(holder)) return null;
  const requests = await load(listUndoRequests(query));
  if (requests.ok) {
    const page = lastPageIfPastEnd(requests.value.page);
    if (page !== null) {
      redirect(hrefWith(UNDO_REQUESTS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = requests.ok ? requests.value.items : [];
  const receipts = await receiptsAskedAbout(items);
  const [timeZone, members, person] = await Promise.all([
    getOrganisationTimeZone(),
    readMembers(
      [...receipts.values()].map(({ memberId }) => memberId).filter((id) => id !== null),
      holder,
    ),
    readPeople(
      items.map(({ requestedBy }) => requestedBy),
      profile,
    ),
  ]);
  const total = requests.ok ? requests.value.page.totalItems : 0;
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={
            requests.ok ? `${String(total)} ${total === 1 ? 'request' : 'requests'}` : ''
          }
          fields={[
            {
              kind: 'select',
              name: 'status',
              label: 'Status',
              allLabel: 'All statuses',
              options: UNDO_STATUSES.map((value) => ({
                value,
                label: UNDO_LABELS[value],
              })),
            },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {!canTenantWide(holder, RECEIPT_VIEW) && (
            <Box sx={{ px: 4, py: 3 }}>
              <Alert severity="info" role="note">
                {SCOPED_UNDO_NOTE}
              </Alert>
            </Box>
          )}
          {!requests.ok ? (
            <ErrorState problem={requests.problem} />
          ) : items.length === 0 ? (
            <EmptyState
              title="No requests"
              description={
                query.status === undefined
                  ? 'When somebody asks to undo a receipt, on the receipt’s own page, it waits here for a second person.'
                  : 'No requests match this filter.'
              }
            />
          ) : (
            <UndoTable
              requests={items}
              receipts={receipts}
              members={members}
              person={person}
              timeZone={timeZone}
            />
          )}
          {requests.ok && <TablePaginationBar page={requests.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
