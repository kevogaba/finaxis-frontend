import { notFound, redirect } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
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
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { MonthlyAmountTable } from '@/modules/deposits/accounts/components/monthly-amount-table';
import { ACCOUNT_PAGE_SIZE } from '@/modules/deposits/accounts/deposit-account-query';
import { amountNow, monthlyPath } from '@/modules/deposits/accounts/deposit-account-rules';
import {
  getDepositAccount,
  listMonthlyAmounts,
  monthlyAmountNow,
} from '@/modules/deposits/accounts/deposit-account-service';
import { viewsAccounts } from '@/modules/deposits/deposits-permissions';
import { familyOfSlug } from '@/modules/deposits/families';
import { depositsToday } from '@/modules/deposits/products/deposit-product-service';

/** Every monthly amount the member agreed to, the latest month first. */
export default async function MonthlyAmountsPage({
  params,
  searchParams,
}: {
  params: Promise<{ family: string; accountId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { family, accountId } = await params;
  if (familyOfSlug(family) !== 'bosa') notFound();
  const query = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsAccounts(holder, 'bosa')) return null; // the layout says so
  const [account, amounts, today, timeZone] = await Promise.all([
    load(getDepositAccount('bosa', accountId)), // cached: the layout's read
    load(listMonthlyAmounts(accountId, parsePaging(query, ACCOUNT_PAGE_SIZE))),
    depositsToday(holder),
    getOrganisationTimeZone(),
  ]);
  if (!account.ok) return null; // the layout renders the failure
  const lastPage = amounts.ok ? lastPageIfPastEnd(amounts.value.page) : null;
  if (lastPage !== null) {
    redirect(
      hrefWith(monthlyPath(accountId), query, { page: lastPage === 0 ? null : String(lastPage) }),
    );
  }
  const items = amounts.ok ? amounts.value.items : [];
  const [counts, people] = await Promise.all([
    // On a later page the one that counts now may be on an earlier page.
    amounts.ok && amounts.value.page.number > 0
      ? load(monthlyAmountNow(accountId, today))
      : { ok: true as const, value: amountNow(items, today) },
    resolveUserNames(items.flatMap(({ createdBy }) => (createdBy === null ? [] : [createdBy]))),
  ]);
  return (
    <ListNavigationProvider>
      <SectionCard
        title="Monthly amount"
        description="What the member agreed to pay each month, the latest month first."
      >
        <ListNavigationProgress />
        <ListBusyRegion>
          {!amounts.ok ? (
            <ErrorState problem={amounts.problem} />
          ) : !counts.ok ? (
            <ErrorState problem={counts.problem} />
          ) : items.length === 0 ? (
            <EmptyState
              title="No amount agreed"
              description="Until one is, the member owes the least monthly deposit in the by-laws, where there is one."
            />
          ) : (
            <>
              <MonthlyAmountTable
                amounts={items}
                now={counts.value}
                today={today}
                people={people}
                timeZone={timeZone}
              />
              <TablePaginationBar page={amounts.value.page} />
            </>
          )}
        </ListBusyRegion>
      </SectionCard>
    </ListNavigationProvider>
  );
}
