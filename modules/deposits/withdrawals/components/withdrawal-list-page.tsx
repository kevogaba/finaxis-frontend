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
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { RecordProblem } from '@/components/data-display/record-problem';
import { viewsAccounts } from '../../deposits-permissions';
import { familyInfo } from '../../families';
import { depositsToday } from '../../products/deposit-product-service';
import { WITHDRAWAL_STATUSES } from '../withdrawal-contract';
import { parseWithdrawalQuery } from '../withdrawal-query';
import {
  NOTICES_PATH,
  SCOPED_WITHDRAWALS_NOTE,
  WITHDRAWAL_LABELS,
  WITHDRAWALS_PATH,
} from '../withdrawal-rules';
import { listWithdrawals, payoutsOf } from '../withdrawal-service';
import { NoticeTable, WithdrawalTable } from './withdrawal-table';

export interface WithdrawalListPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Every withdrawal, or only the notices that wait, a page at a time. */
export async function WithdrawalListPage({
  notices,
  searchParams,
}: WithdrawalListPageProps & { notices: boolean }) {
  const params = toSearchParams(await searchParams);
  const query = parseWithdrawalQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!viewsAccounts(holder, 'savings')) {
    return <RecordProblem subject="Withdrawals" problem={null} />;
  }
  const [read, timeZone, today] = await Promise.all([
    load(listWithdrawals(notices ? { ...query, status: 'NOTICE' } : query)),
    getOrganisationTimeZone(),
    depositsToday(holder),
  ]);
  const lastPage = read.ok ? lastPageIfPastEnd(read.value.page) : null;
  if (lastPage !== null) {
    redirect(
      hrefWith(notices ? NOTICES_PATH : WITHDRAWALS_PATH, params, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }
  const items = read.ok ? read.value.items : [];
  const [members, payouts] = await Promise.all([
    readMembers(
      items.map(({ memberId }) => memberId),
      holder,
    ),
    payoutsOf(items, holder),
  ]);
  const total = read.ok ? read.value.page.totalItems : 0;
  const things = notices ? ['notice', 'notices'] : ['withdrawal', 'withdrawals'];
  const notes = [
    ...(canTenantWide(holder, familyInfo('savings').accountView) ? [] : [SCOPED_WITHDRAWALS_NOTE]),
    ...(notices
      ? ['No money is held for a notice. When its day comes, the account has to have enough.']
      : []),
  ];
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={read.ok ? `${String(total)} ${things[total === 1 ? 0 : 1] ?? ''}` : ''}
          fields={
            notices
              ? []
              : [
                  {
                    kind: 'select',
                    name: 'status',
                    label: 'Status',
                    allLabel: 'All statuses',
                    options: WITHDRAWAL_STATUSES.map((value) => ({
                      value,
                      label: WITHDRAWAL_LABELS[value],
                    })),
                  },
                ]
          }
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
          {!read.ok ? (
            <ErrorState problem={read.problem} />
          ) : items.length === 0 ? (
            <EmptyState
              title={notices ? 'No notices' : 'No withdrawals'}
              description={
                notices
                  ? 'A large withdrawal a member announces waits here until it can be paid.'
                  : query.status
                    ? 'No withdrawals match this status.'
                    : 'Money is taken out from the page of a savings account, and shows here.'
              }
            />
          ) : notices ? (
            <NoticeTable withdrawals={items} members={members} today={today} />
          ) : (
            <WithdrawalTable
              withdrawals={items}
              members={members}
              payouts={payouts}
              timeZone={timeZone}
            />
          )}
          {read.ok && <TablePaginationBar page={read.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
