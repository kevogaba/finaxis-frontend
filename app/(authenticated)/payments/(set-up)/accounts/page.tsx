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
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { SettlementAccountTable } from '@/modules/payments/accounts/components/settlement-account-table';
import { ACCOUNT_STATUSES } from '@/modules/payments/accounts/settlement-account-contract';
import { parseAccountQuery } from '@/modules/payments/accounts/settlement-account-query';
import {
  ACCOUNTS_PATH,
  proposesAccounts,
  STATUS_LABELS,
} from '@/modules/payments/accounts/settlement-account-rules';
import { listAccounts } from '@/modules/payments/accounts/settlement-account-service';

export const metadata: Metadata = { title: 'Bank accounts and floats' };

interface AccountsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The bank accounts, mobile money floats and cheque clearing accounts. The workspace's layout has
 * already refused a reader without the view. */
export default async function AccountsPage({ searchParams }: AccountsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseAccountQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const [accounts, branches] = await Promise.all([load(listAccounts(query)), getBranchIndex()]);
  if (accounts.ok) {
    const page = lastPageIfPastEnd(accounts.value.page);
    if (page !== null) {
      redirect(hrefWith(ACCOUNTS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const total = accounts.ok ? accounts.value.page.totalItems : 0;

  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone="UTC"
          resultLabel={accounts.ok ? `${total} ${total === 1 ? 'account' : 'accounts'}` : ''}
          fields={[
            {
              kind: 'select',
              name: 'status',
              label: 'Status',
              allLabel: 'All statuses',
              options: ACCOUNT_STATUSES.map((status) => ({
                value: status,
                label: STATUS_LABELS[status],
              })),
            },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {!accounts.ok ? (
            <ErrorState problem={accounts.problem} />
          ) : accounts.value.items.length === 0 ? (
            <EmptyState
              title="No accounts"
              description={
                query.status
                  ? 'No accounts match this filter.'
                  : proposesAccounts(holder)
                    ? 'Add each bank account and mobile money float the institution keeps. Its files need a layout first: see File layouts.'
                    : 'No account has been added yet.'
              }
            />
          ) : (
            <SettlementAccountTable accounts={accounts.value.items} branches={branches} />
          )}
          {accounts.ok && <TablePaginationBar page={accounts.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
