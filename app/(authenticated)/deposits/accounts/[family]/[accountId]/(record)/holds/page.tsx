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
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { ACCOUNT_PAGE_SIZE } from '@/modules/deposits/accounts/deposit-account-query';
import { changesAccount } from '@/modules/deposits/accounts/deposit-account-rules';
import { getDepositAccount } from '@/modules/deposits/accounts/deposit-account-service';
import { viewsAccounts } from '@/modules/deposits/deposits-permissions';
import { familyOfSlug } from '@/modules/deposits/families';
import { DepositHoldTable } from '@/modules/deposits/requests/components/deposit-hold-table';
import { WaitingRequest } from '@/modules/deposits/requests/components/waiting-request';
import { holdsPath } from '@/modules/deposits/requests/deposit-request-rules';
import {
  listDepositHolds,
  waitingRequest,
} from '@/modules/deposits/requests/deposit-request-service';

interface DepositHoldsPageProps {
  params: Promise<{ family: string; accountId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** What loans and court orders keep, or kept, in the account. */
export default async function DepositHoldsPage({ params, searchParams }: DepositHoldsPageProps) {
  const { family: slug, accountId } = await params;
  const family = familyOfSlug(slug);
  if (family === null) notFound();
  const query = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsAccounts(holder, family)) return null; // the layout says so
  const [read, holds, waiting, timeZone] = await Promise.all([
    load(getDepositAccount(family, accountId)), // cached: the layout's read
    load(listDepositHolds(family, accountId, parsePaging(query, ACCOUNT_PAGE_SIZE))),
    waitingRequest(family, accountId),
    getOrganisationTimeZone(),
  ]);
  if (!read.ok) return null; // the layout renders the failure
  const { account } = read.value;
  const lastPage = holds.ok ? lastPageIfPastEnd(holds.value.page) : null;
  if (lastPage !== null) {
    redirect(
      hrefWith(holdsPath(family, accountId), query, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }
  const request = waiting.ok ? waiting.value.request : null;
  return (
    <PageStack>
      {request && <WaitingRequest family={family} request={request} />}
      <ListNavigationProvider>
        <SectionCard
          title="Pledges and holds"
          description="Pledges for loans come and go with the loan. A legal hold stays until somebody asks to lift it and a second person approves."
        >
          <ListNavigationProgress />
          <ListBusyRegion>
            {!holds.ok ? (
              <ErrorState problem={holds.problem} />
            ) : holds.value.items.length === 0 ? (
              <EmptyState
                title="Nothing is held"
                description="Money pledged for a loan or kept for a court order shows here."
              />
            ) : (
              <>
                <DepositHoldTable
                  holds={holds.value.items}
                  account={{
                    id: account.id,
                    family,
                    accountNumber: account.accountNumber,
                    currencyCode: account.currencyCode,
                  }}
                  lifts={request === null && changesAccount(holder, family, account)}
                  timeZone={timeZone}
                  contextOrganisationId={selected.context.organization.id}
                />
                <TablePaginationBar page={holds.value.page} />
              </>
            )}
          </ListBusyRegion>
        </SectionCard>
      </ListNavigationProvider>
    </PageStack>
  );
}
