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
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { ACCOUNT_PAGE_SIZE } from '@/modules/deposits/accounts/deposit-account-query';
import { getDepositAccount } from '@/modules/deposits/accounts/deposit-account-service';
import { viewsAccounts } from '@/modules/deposits/deposits-permissions';
import { familyOfSlug } from '@/modules/deposits/families';
import { isTerm } from '@/modules/deposits/products/deposit-product-rules';
import { TermTable } from '@/modules/deposits/terms/components/term-table';
import { termsPath } from '@/modules/deposits/terms/term-rules';
import { listTerms } from '@/modules/deposits/terms/term-service';

interface TermsPageProps {
  params: Promise<{ family: string; accountId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Every time the money of a fixed or call deposit was placed. */
export default async function TermsPage({ params, searchParams }: TermsPageProps) {
  const { family, accountId } = await params;
  if (familyOfSlug(family) !== 'savings') notFound();
  const query = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  if (!viewsAccounts(permissionHolder(selected.profile), 'savings')) return null; // the layout says so
  const [read, terms] = await Promise.all([
    load(getDepositAccount('savings', accountId)), // cached: the layout's read
    load(listTerms(accountId, parsePaging(query, ACCOUNT_PAGE_SIZE))),
  ]);
  if (!read.ok) return null; // the layout renders the failure
  if (!isTerm(read.value.account.productType)) notFound();
  const lastPage = terms.ok ? lastPageIfPastEnd(terms.value.page) : null;
  if (lastPage !== null) {
    redirect(
      hrefWith(termsPath(accountId), query, { page: lastPage === 0 ? null : String(lastPage) }),
    );
  }
  return (
    <ListNavigationProvider>
      <SectionCard
        title="Terms"
        description="Every time the money was placed, the newest first. A rate stays as it was when the money was placed."
      >
        <ListNavigationProgress />
        <ListBusyRegion>
          {!terms.ok ? (
            <ErrorState problem={terms.problem} />
          ) : terms.value.items.length === 0 ? (
            <EmptyState
              title="Nothing was placed yet"
              description="The deposit starts, and earns its rate, once its money is placed."
            />
          ) : (
            <>
              <TermTable terms={terms.value.items} />
              <TablePaginationBar page={terms.value.page} />
            </>
          )}
        </ListBusyRegion>
      </SectionCard>
    </ListNavigationProvider>
  );
}
