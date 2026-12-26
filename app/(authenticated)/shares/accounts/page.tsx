import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { HeaderActions } from '@/components/data-display/header-actions';
import { PageHeader } from '@/components/shell/page-header';
import { viewableBranchOptions, withAppliedBranch } from '@/lib/api/branch-options';
import { load } from '@/lib/api/load';
import { getBranchIndexResult } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { shortId } from '@/lib/format';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { ShareAccountTable } from '@/modules/shares/accounts/components/share-account-table';
import { recordsPayments, SHARE_PAYMENT_PATH } from '@/modules/shares/accounts/payment-rules';
import { SHARE_ACCOUNT_STATUSES } from '@/modules/shares/accounts/share-account-contract';
import { parseShareAccountQuery } from '@/modules/shares/accounts/share-account-query';
import {
  SCOPED_ACCOUNTS_NOTE,
  SHARE_ACCOUNTS_PATH,
} from '@/modules/shares/accounts/share-account-rules';
import { listShareAccounts } from '@/modules/shares/accounts/share-account-service';
import { shareProductChoices } from '@/modules/shares/openings/opening-shares-service';
import { SHARE_ACCOUNT_VIEW, viewsShareAccounts } from '@/modules/shares/shares-permissions';

export const metadata: Metadata = { title: 'Share accounts' };

interface ShareAccountsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Every member's share accounts, by account number, in the branches the reader may view. */
export default async function ShareAccountsPage({ searchParams }: ShareAccountsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseShareAccountQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const header = (
    <PageHeader
      eyebrow="Shares"
      title="Share accounts"
      description="What each member has paid for shares. A member has one account for each share product."
      actions={
        recordsPayments(holder) && (
          <HeaderActions
            subject="share accounts"
            primary={{ id: 'pay', label: 'Record payment', href: SHARE_PAYMENT_PATH }}
          />
        )
      }
    />
  );
  if (!viewsShareAccounts(holder)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }
  const [accounts, branches, products] = await Promise.all([
    load(listShareAccounts(query)),
    getBranchIndexResult(),
    shareProductChoices(holder),
  ]);
  if (accounts.ok) {
    const lastPage = lastPageIfPastEnd(accounts.value.page);
    if (lastPage !== null) {
      redirect(
        hrefWith(SHARE_ACCOUNTS_PATH, params, { page: lastPage === 0 ? null : String(lastPage) }),
      );
    }
  }
  const items = accounts.ok ? accounts.value.items : [];
  const members = await readMembers(
    items.map(({ memberId }) => memberId),
    holder,
  );
  const scoped = !canTenantWide(holder, SHARE_ACCOUNT_VIEW);
  const branchOptions = withAppliedBranch(
    viewableBranchOptions(holder, SHARE_ACCOUNT_VIEW, branches.entries),
    query.branchId ?? null,
  );
  const notes = [
    scoped && SCOPED_ACCOUNTS_NOTE,
    branches.capped && 'Only the first 500 branches are listed in the Branch filter.',
    products?.more && 'Only the first 100 products are listed in the Product filter.',
  ].filter((note): note is string => typeof note === 'string');
  const fields: ToolbarField[] = [
    ...(products
      ? [
          {
            kind: 'select' as const,
            name: 'share_product_id',
            label: 'Product',
            allLabel: 'All products',
            options: products.products.map(({ id, name }) => ({ value: id, label: name })),
          },
        ]
      : []),
    ...(branchOptions.length > 0
      ? [
          {
            kind: 'select' as const,
            name: 'branch_id',
            label: 'Branch',
            allLabel: scoped ? 'All your branches' : 'All branches',
            options: branchOptions,
          },
        ]
      : []),
    {
      kind: 'select',
      name: 'status',
      label: 'Status',
      allLabel: 'All statuses',
      options: SHARE_ACCOUNT_STATUSES.map((value) => ({ value, label: humanizeEnum(value) })),
    },
  ];
  const filtered = [query.productId, query.branchId, query.status].some(
    (value) => value !== undefined,
  );
  const total = accounts.ok ? accounts.value.page.totalItems : 0;
  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone="UTC"
            resultLabel={
              accounts.ok ? `${String(total)} ${total === 1 ? 'account' : 'accounts'}` : ''
            }
            fields={fields}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {notes.length > 0 && (
              <Box sx={{ display: 'grid', gap: 1.5, px: 4, py: 3 }}>
                {notes.map((note) => (
                  <Alert key={note} severity="info" role="note">
                    {note}
                  </Alert>
                ))}
              </Box>
            )}
            {!accounts.ok ? (
              accounts.problem.code === 'forbidden' && query.branchId !== undefined ? (
                <EmptyState
                  title="You don't have access to this branch's share accounts."
                  description="Choose one of your branches in the Branch filter, or clear it."
                />
              ) : (
                <ErrorState problem={accounts.problem} />
              )
            ) : items.length === 0 ? (
              <EmptyState
                title="No share accounts"
                description={
                  filtered
                    ? 'No share accounts match these filters.'
                    : "A member's account opens with their first payment for shares."
                }
              />
            ) : (
              <ShareAccountTable
                accounts={items}
                members={members}
                branchLabel={(id) => branches.entries.get(id)?.name ?? `Branch ${shortId(id)}`}
              />
            )}
            {accounts.ok && <TablePaginationBar page={accounts.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
