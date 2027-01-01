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
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { viewableBranchOptions, withAppliedBranch } from '@/lib/api/branch-options';
import { load } from '@/lib/api/load';
import { getBranchIndexResult } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { RecordProblem } from '@/components/data-display/record-problem';
import { viewsAccounts } from '../../deposits-permissions';
import { familyInfo, type DepositFamily } from '../../families';
import { ACCOUNT_NUMBER_MAX, parseAccountQuery } from '../deposit-account-query';
import { SCOPED_ACCOUNTS_NOTE, statusesOf } from '../deposit-account-rules';
import { listDepositAccounts, productChoices } from '../deposit-account-service';
import { DepositAccountTable } from './deposit-account-table';

export interface AccountListPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const EMPTY: Record<DepositFamily, string> = {
  savings: 'A savings account shows here once it is opened for a member.',
  bosa: "A member's account opens with the first money they pay into it.",
};

/** One family's accounts, a page at a time, in the branches the reader may view. */
export async function AccountListPage({
  family,
  searchParams,
}: AccountListPageProps & { family: DepositFamily }) {
  const params = toSearchParams(await searchParams);
  const query = parseAccountQuery(family, params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!viewsAccounts(holder, family)) {
    // The menu opens the savings tab, which a reader of member deposits alone doesn't have.
    if (family === 'savings' && viewsAccounts(holder, 'bosa')) {
      redirect(familyInfo('bosa').accountsPath);
    }
    return <RecordProblem subject="Accounts" problem={null} />;
  }
  const { accountsPath, accountView } = familyInfo(family);
  const [accounts, branches, products] = await Promise.all([
    load(listDepositAccounts(family, query)),
    getBranchIndexResult(),
    productChoices(family, holder),
  ]);
  const lastPage = accounts.ok ? lastPageIfPastEnd(accounts.value.page) : null;
  if (lastPage !== null) {
    redirect(hrefWith(accountsPath, params, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  const items = accounts.ok ? accounts.value.items : [];
  const members = await readMembers(
    items.map(({ memberId }) => memberId),
    holder,
  );
  const scoped = !canTenantWide(holder, accountView);
  const branchOptions = withAppliedBranch(
    viewableBranchOptions(holder, accountView, branches.entries),
    query.branchId ?? null,
  );
  const notes = [
    scoped && SCOPED_ACCOUNTS_NOTE,
    branches.capped && 'Only the first 500 branches are listed in the Branch filter.',
    products?.more && 'Only the first 100 products are listed in the Product filter.',
  ].filter((note): note is string => typeof note === 'string');
  const fields: ToolbarField[] = [
    {
      kind: 'search',
      name: 'number',
      label: 'Account or member number',
      placeholder: 'The whole number',
      maxLength: ACCOUNT_NUMBER_MAX,
    },
    ...(products
      ? [
          {
            kind: 'select' as const,
            name: 'product_id',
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
      options: statusesOf(family).map((value) => ({ value, label: humanizeEnum(value) })),
    },
  ];
  const filtered = [query.number, query.productId, query.branchId, query.status].some(
    (value) => value !== undefined,
  );
  const total = accounts.ok ? accounts.value.page.totalItems : 0;
  return (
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
                title="You don't have access to this branch's accounts."
                description="Choose one of your branches in the Branch filter, or clear it."
              />
            ) : (
              <ErrorState problem={accounts.problem} />
            )
          ) : items.length === 0 ? (
            <EmptyState
              title="No accounts"
              description={
                filtered
                  ? 'No accounts match. An account or member number is matched whole.'
                  : EMPTY[family]
              }
            />
          ) : (
            <DepositAccountTable family={family} accounts={items} members={members} />
          )}
          {accounts.ok && <TablePaginationBar page={accounts.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
