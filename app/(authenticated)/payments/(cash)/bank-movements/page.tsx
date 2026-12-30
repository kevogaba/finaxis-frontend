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
import { MovementTable } from '@/modules/payments/movements/components/movement-table';
import { MOVEMENT_STATUSES } from '@/modules/payments/movements/movement-contract';
import { LATE, parseMovementQuery } from '@/modules/payments/movements/movement-query';
import {
  MOVEMENT_LABELS,
  MOVEMENTS_PATH,
  SCOPED_MOVEMENTS_NOTE,
} from '@/modules/payments/movements/movement-rules';
import { listMovements, readPlaces } from '@/modules/payments/movements/movement-service';
import { TILL_VIEW, viewsTills } from '@/modules/payments/payments-permissions';
import { LAST_DAY } from '@/modules/payments/receipts/receive-form';
import { readToday } from '@/modules/payments/receipts/receipt-service';

export const metadata: Metadata = { title: 'To and from the bank' };

interface MovementsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Money asked for, on its way and arrived, between vaults, bank accounts and floats. */
export default async function MovementsPage({ searchParams }: MovementsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseMovementQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  // The section's layout says so to a reader without them.
  if (!viewsTills(holder)) return null;
  const today = await readToday();
  // What is late can't be told without today's date: say so, never call everything late.
  const movements =
    query.show === LATE && !today.ok
      ? today
      : await load(listMovements(query, today.ok ? today.value : null));
  if (movements.ok) {
    const page = lastPageIfPastEnd(movements.value.page);
    if (page !== null) {
      redirect(hrefWith(MOVEMENTS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = movements.ok ? movements.value.items : [];
  const [timeZone, place, person] = await Promise.all([
    getOrganisationTimeZone(),
    readPlaces(items, holder),
    readPeople(
      items.map(({ requestedBy }) => requestedBy),
      profile,
    ),
  ]);
  const total = movements.ok ? movements.value.page.totalItems : 0;
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={
            movements.ok ? `${String(total)} ${total === 1 ? 'movement' : 'movements'}` : ''
          }
          fields={[
            {
              kind: 'select',
              name: 'status',
              label: 'Status',
              allLabel: 'All statuses',
              options: [
                { value: LATE, label: 'Late' },
                ...MOVEMENT_STATUSES.map((value) => ({ value, label: MOVEMENT_LABELS[value] })),
              ],
            },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {!canTenantWide(holder, TILL_VIEW) && (
            <Box sx={{ px: 4, py: 3 }}>
              <Alert severity="info" role="note">
                {SCOPED_MOVEMENTS_NOTE}
              </Alert>
            </Box>
          )}
          {!movements.ok ? (
            <ErrorState problem={movements.problem} />
          ) : items.length === 0 ? (
            <EmptyState
              title="No movements"
              description={
                query.show === undefined
                  ? 'Cash taken to the bank, or money moved to a float, is asked for here.'
                  : 'No movements match this filter.'
              }
            />
          ) : (
            <MovementTable
              movements={items}
              place={place}
              person={person}
              timeZone={timeZone}
              today={today.ok ? today.value : LAST_DAY}
            />
          )}
          {movements.ok && <TablePaginationBar page={movements.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
