import type { PermissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import type { Loaded } from '@/lib/api/load';
import type { Page } from '@/lib/api/wire';
import { readMembers } from '@/modules/members/data-requests/request-service';
import type { TillMovement } from '../till-contract';
import { MovementsTable } from './movements-table';

/** The cash in and out of a day, paginated in the address, with the members it was for. */
export async function MovementsSection({
  movements,
  currencyCode,
  timeZone,
  holder,
}: {
  movements: Loaded<Page<TillMovement>>;
  currencyCode: string;
  timeZone: string;
  holder: PermissionHolder;
}) {
  const items = movements.ok ? movements.value.items : [];
  const members = await readMembers(
    items.flatMap(({ origin }) => (origin?.memberId ? [origin.memberId] : [])),
    holder,
  );
  return (
    <ListNavigationProvider>
      <SectionCard title="Cash in and out" description={`Newest first. Times are in ${timeZone}.`}>
        <ListNavigationProgress />
        <ListBusyRegion>
          {!movements.ok ? (
            <ErrorState problem={movements.problem} />
          ) : items.length === 0 ? (
            <EmptyState title="No cash has moved" description="Each movement shows here." />
          ) : (
            <>
              <MovementsTable
                movements={items}
                currencyCode={currencyCode}
                members={members}
                timeZone={timeZone}
              />
              <TablePaginationBar page={movements.value.page} />
            </>
          )}
        </ListBusyRegion>
      </SectionCard>
    </ListNavigationProvider>
  );
}
