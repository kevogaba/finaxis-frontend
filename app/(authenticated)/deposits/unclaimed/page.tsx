import type { Metadata } from 'next';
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
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { DepositProblemPage } from '@/modules/deposits/components/deposit-problem';
import { viewsAccounts } from '@/modules/deposits/deposits-permissions';
import { familyInfo } from '@/modules/deposits/families';
import { depositsToday } from '@/modules/deposits/products/deposit-product-service';
import { UnclaimedTable } from '@/modules/deposits/unclaimed/components/unclaimed-table';
import { CASE_STATUSES } from '@/modules/deposits/unclaimed/unclaimed-contract';
import { parseUnclaimedQuery } from '@/modules/deposits/unclaimed/unclaimed-query';
import {
  CASE_LABELS,
  SCOPED_CASES_NOTE,
  UNCLAIMED_PATH,
} from '@/modules/deposits/unclaimed/unclaimed-rules';
import { accountsOf, listUnclaimedCases } from '@/modules/deposits/unclaimed/unclaimed-service';
import { readMembers } from '@/modules/members/data-requests/request-service';

const TITLE = 'Unclaimed savings';
const EYEBROW = 'Deposits and savings';
export const metadata: Metadata = { title: TITLE };

/** Savings nobody has used for as long as the law allows, a page at a time. */
export default async function UnclaimedSavingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = toSearchParams(await searchParams);
  const query = parseUnclaimedQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!viewsAccounts(holder, 'savings')) {
    return <DepositProblemPage eyebrow={EYEBROW} title={TITLE} problem={null} />;
  }
  const [read, timeZone, today] = await Promise.all([
    load(listUnclaimedCases(query)),
    getOrganisationTimeZone(),
    depositsToday(holder),
  ]);
  const lastPage = read.ok ? lastPageIfPastEnd(read.value.page) : null;
  if (lastPage !== null) {
    redirect(hrefWith(UNCLAIMED_PATH, params, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  const cases = read.ok ? read.value.items : [];
  const [accounts, members] = await Promise.all([
    accountsOf(cases),
    readMembers(
      cases.map(({ memberId }) => memberId),
      holder,
    ),
  ]);
  const total = read.ok ? read.value.page.totalItems : 0;
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title={TITLE}
        description="Savings nobody has used for as long as the law allows."
      />
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={timeZone}
            resultLabel={read.ok ? `${String(total)} ${total === 1 ? 'account' : 'accounts'}` : ''}
            fields={[
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: 'All statuses',
                options: CASE_STATUSES.map((value) => ({ value, label: CASE_LABELS[value] })),
              },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {!canTenantWide(holder, familyInfo('savings').accountView) && (
              <Box sx={{ px: 4, py: 3 }}>
                <Alert severity="info" role="note">
                  {SCOPED_CASES_NOTE}
                </Alert>
              </Box>
            )}
            {!read.ok ? (
              <ErrorState problem={read.problem} />
            ) : cases.length === 0 ? (
              <EmptyState
                title="No unclaimed savings"
                description={
                  query.status
                    ? 'No savings match this status.'
                    : 'An account shows here by itself once nobody used it for as long as the law allows, where the regulatory pack states that time.'
                }
              />
            ) : (
              <UnclaimedTable cases={cases} accounts={accounts} members={members} today={today} />
            )}
            {read.ok && <TablePaginationBar page={read.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
