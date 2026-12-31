import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAllAtBranch, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { shortId } from '@/lib/format';
import { listInterestDays } from '@/modules/deposits/daily-interest/daily-interest-service';
import { InterestDayTable } from '@/modules/deposits/daily-interest/components/interest-day-table';
import { familyOfSlug } from '@/modules/deposits/families';
import {
  dailyInterestPath,
  viewsProducts,
} from '@/modules/deposits/products/deposit-product-rules';

export const metadata: Metadata = { title: 'Daily interest' };

interface DailyInterestPageProps {
  params: Promise<{ family: string; productId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** What a savings product earned its members each day, for finance to check. */
export default async function DailyInterestPage({ params, searchParams }: DailyInterestPageProps) {
  const { family, productId } = await params;
  if (familyOfSlug(family) !== 'savings') notFound();
  const query = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  // The layout says why there is no record to show.
  if (!viewsProducts(holder, 'savings')) return null;
  const [days, branches] = await Promise.all([
    load(listInterestDays(productId, parsePaging(query, 20))),
    getBranchIndex(),
  ]);
  const lastPage = days.ok ? lastPageIfPastEnd(days.value.page) : null;
  if (lastPage !== null) {
    redirect(
      hrefWith(dailyInterestPath(productId), query, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }
  return (
    <ListNavigationProvider>
      <SectionCard
        title="Daily interest"
        description="Worked out by itself each time a business day ends. Nobody has to do anything here."
      >
        <ListNavigationProgress />
        <ListBusyRegion>
          {!days.ok ? (
            <ErrorState problem={days.problem} />
          ) : days.value.items.length === 0 ? (
            <EmptyState
              title="No interest yet"
              description="The first day shows once a business day ended with money in this product."
            />
          ) : (
            <>
              <InterestDayTable
                days={days.value.items}
                branchLabel={(id) => branches.get(id)?.name ?? `Branch ${shortId(id)}`}
                opensJournalsAt={(id) => canAllAtBranch(holder, ['journal.view'], id)}
              />
              <TablePaginationBar page={days.value.page} />
            </>
          )}
        </ListBusyRegion>
      </SectionCard>
    </ListNavigationProvider>
  );
}
