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
import { TILL_VIEW, viewsTills } from '@/modules/payments/payments-permissions';
import { TransferTable } from '@/modules/payments/transfers/components/transfer-table';
import { TRANSFER_STATUSES } from '@/modules/payments/transfers/transfer-contract';
import { parseTransferQuery } from '@/modules/payments/transfers/transfer-query';
import {
  SCOPED_TRANSFERS_NOTE,
  TRANSFER_STATUS_LABELS,
  TRANSFERS_PATH,
} from '@/modules/payments/transfers/transfer-rules';
import { listTransfers, readEnds } from '@/modules/payments/transfers/transfer-service';

export const metadata: Metadata = { title: 'Cash between tills' };

interface TransfersPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Cash asked for, on its way and received, between the tills the reader may view. */
export default async function TransfersPage({ searchParams }: TransfersPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseTransferQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  // The section's layout says so to a reader without them.
  if (!viewsTills(holder)) return null;
  const transfers = await load(listTransfers(query));
  if (transfers.ok) {
    const page = lastPageIfPastEnd(transfers.value.page);
    if (page !== null) {
      redirect(hrefWith(TRANSFERS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = transfers.ok ? transfers.value.items : [];
  const [timeZone, tills, person] = await Promise.all([
    getOrganisationTimeZone(),
    readEnds(items),
    readPeople(
      items.map(({ requestedBy }) => requestedBy),
      profile,
    ),
  ]);
  const total = transfers.ok ? transfers.value.page.totalItems : 0;
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={
            transfers.ok ? `${String(total)} ${total === 1 ? 'transfer' : 'transfers'}` : ''
          }
          fields={[
            {
              kind: 'select',
              name: 'status',
              label: 'Status',
              allLabel: 'All statuses',
              options: TRANSFER_STATUSES.map((value) => ({
                value,
                label: TRANSFER_STATUS_LABELS[value],
              })),
            },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {!canTenantWide(holder, TILL_VIEW) && (
            <Box sx={{ px: 4, py: 3 }}>
              <Alert severity="info" role="note">
                {SCOPED_TRANSFERS_NOTE}
              </Alert>
            </Box>
          )}
          {!transfers.ok ? (
            <ErrorState problem={transfers.problem} />
          ) : items.length === 0 ? (
            <EmptyState
              title="No transfers"
              description={
                query.status === undefined
                  ? 'Whoever holds a till sends its cash from My till.'
                  : 'No transfers match this filter.'
              }
            />
          ) : (
            <TransferTable transfers={items} tills={tills} person={person} timeZone={timeZone} />
          )}
          {transfers.ok && <TablePaginationBar page={transfers.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
