import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readPeople } from '@/modules/members/changes/change-people';
import { CARRIED_PATH } from '@/modules/payments/carry-forward/carry-rules';
import { listCarried, nameSubject } from '@/modules/payments/carry-forward/carry-service';
import { CarriedTable } from '@/modules/payments/carry-forward/components/carried-table';
import { viewsStatements } from '@/modules/payments/payments-permissions';
import { knownAccounts } from '@/modules/payments/statements/statement-service';

export const metadata: Metadata = { title: 'Left for the next day' };

interface CarriedForwardPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** What each day ended without, and why, the latest first. */
export default async function CarriedForwardPage({ searchParams }: CarriedForwardPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  // The section's layout says so to a reader without them.
  if (!viewsStatements(holder)) return null;
  const [carried, accounts, timeZone] = await Promise.all([
    load(listCarried(parsePaging(params, 20))),
    knownAccounts(holder),
    getOrganisationTimeZone(),
  ]);
  if (carried.ok) {
    const page = lastPageIfPastEnd(carried.value.page);
    if (page !== null) {
      redirect(hrefWith(CARRIED_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = carried.ok ? carried.value.items : [];
  const [rows, person] = await Promise.all([
    Promise.all(
      items.map(async (one) => ({
        carried: one,
        subject: await nameSubject(one.subject, holder, accounts),
      })),
    ),
    readPeople(
      items.map(({ createdBy }) => createdBy),
      selected.profile,
    ),
  ]);
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListNavigationProgress />
        <ListBusyRegion>
          {!carried.ok ? (
            <ErrorState problem={carried.problem} />
          ) : items.length === 0 ? (
            <EmptyState
              title="Nothing was left"
              description="A day that ends without a statement, or with something past its last day, is listed here with the reason."
            />
          ) : (
            <CarriedTable rows={rows} person={person} timeZone={timeZone} />
          )}
          {carried.ok && <TablePaginationBar page={carried.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
