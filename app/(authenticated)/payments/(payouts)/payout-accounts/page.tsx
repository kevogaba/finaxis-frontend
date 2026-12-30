import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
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
import { viewsAllPayoutAccounts } from '@/modules/payments/payments-permissions';
import { PayoutAccountTable } from '@/modules/payments/payout-accounts/components/payout-account-table';
import { PAYOUT_ACCOUNT_STATUSES } from '@/modules/payments/payout-accounts/payout-account-contract';
import { parsePayoutAccountQuery } from '@/modules/payments/payout-accounts/payout-account-query';
import {
  PAYOUT_ACCOUNT_LABELS,
  PAYOUT_ACCOUNTS_PATH,
} from '@/modules/payments/payout-accounts/payout-account-rules';
import { listPayoutAccounts } from '@/modules/payments/payout-accounts/payout-account-service';

export const metadata: Metadata = { title: 'Where members are paid' };

interface PayoutAccountsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Every member's payout accounts, and what waits for a second person among them. */
export default async function PayoutAccountsPage({ searchParams }: PayoutAccountsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parsePayoutAccountQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  // The section is open to a reader at one branch, this tab isn't.
  if (!viewsAllPayoutAccounts(holder)) {
    return (
      <Paper>
        <ForbiddenState />
      </Paper>
    );
  }
  const accounts = await load(listPayoutAccounts(query));
  if (accounts.ok) {
    const page = lastPageIfPastEnd(accounts.value.page);
    if (page !== null) {
      redirect(hrefWith(PAYOUT_ACCOUNTS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = accounts.ok ? accounts.value.items : [];
  const [timeZone, members, person] = await Promise.all([
    getOrganisationTimeZone(),
    readMembers(
      items.map(({ memberId }) => memberId),
      holder,
    ),
    readPeople(
      items.map(({ proposedBy }) => proposedBy),
      profile,
    ),
  ]);
  const total = accounts.ok ? accounts.value.page.totalItems : 0;
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={
            accounts.ok ? `${String(total)} ${total === 1 ? 'account' : 'accounts'}` : ''
          }
          fields={[
            {
              kind: 'select',
              name: 'status',
              label: 'Status',
              allLabel: 'All statuses',
              options: PAYOUT_ACCOUNT_STATUSES.map((value) => ({
                value,
                label: PAYOUT_ACCOUNT_LABELS[value],
              })),
            },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {!accounts.ok ? (
            <ErrorState problem={accounts.problem} />
          ) : items.length === 0 ? (
            <EmptyState
              title="No accounts"
              description={
                query.status === undefined
                  ? 'Add a member’s account on the Payments tab of their record.'
                  : 'No accounts match this filter.'
              }
            />
          ) : (
            <PayoutAccountTable
              accounts={items}
              members={members}
              person={person}
              timeZone={timeZone}
            />
          )}
          {accounts.ok && <TablePaginationBar page={accounts.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
