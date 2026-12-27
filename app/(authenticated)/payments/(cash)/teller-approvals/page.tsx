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
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { TILL_VIEW, viewsTills } from '@/modules/payments/payments-permissions';
import { TellerApprovalTable } from '@/modules/payments/teller-approvals/components/teller-approval-table';
import { TELLER_APPROVAL_STATUSES } from '@/modules/payments/teller-approvals/teller-approval-contract';
import { parseTellerApprovalQuery } from '@/modules/payments/teller-approvals/teller-approval-query';
import {
  SCOPED_APPROVALS_NOTE,
  TELLER_APPROVAL_LABELS,
  TELLER_APPROVALS_PATH,
} from '@/modules/payments/teller-approvals/teller-approval-rules';
import { listTellerApprovals } from '@/modules/payments/teller-approvals/teller-approval-service';

export const metadata: Metadata = { title: 'Above a limit' };

interface TellerApprovalsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The cash tellers asked to take or pay above their own limit, at the tills the reader may view. */
export default async function TellerApprovalsPage({ searchParams }: TellerApprovalsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseTellerApprovalQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  // The section's layout says so to a reader without them.
  if (!viewsTills(holder)) return null;
  const approvals = await load(listTellerApprovals(query));
  if (approvals.ok) {
    const page = lastPageIfPastEnd(approvals.value.page);
    if (page !== null) {
      redirect(hrefWith(TELLER_APPROVALS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = approvals.ok ? approvals.value.items : [];
  const [timeZone, members, person] = await Promise.all([
    getOrganisationTimeZone(),
    readMembers(
      items.map(({ memberId }) => memberId),
      holder,
    ),
    readPeople(
      items.map(({ requestedBy }) => requestedBy),
      profile,
    ),
  ]);
  const total = approvals.ok ? approvals.value.page.totalItems : 0;
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={
            approvals.ok ? `${String(total)} ${total === 1 ? 'request' : 'requests'}` : ''
          }
          fields={[
            {
              kind: 'select',
              name: 'status',
              label: 'Status',
              allLabel: 'All statuses',
              options: TELLER_APPROVAL_STATUSES.map((value) => ({
                value,
                label: TELLER_APPROVAL_LABELS[value],
              })),
            },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {!canTenantWide(holder, TILL_VIEW) && (
            <Box sx={{ px: 4, py: 3 }}>
              <Alert severity="info" role="note">
                {SCOPED_APPROVALS_NOTE}
              </Alert>
            </Box>
          )}
          {!approvals.ok ? (
            <ErrorState problem={approvals.problem} />
          ) : items.length === 0 ? (
            <EmptyState
              title="No requests"
              description={
                query.status === undefined
                  ? 'A teller asks here when a member’s cash is above the teller’s own limit.'
                  : 'No requests match this filter.'
              }
            />
          ) : (
            <TellerApprovalTable
              approvals={items}
              members={members}
              person={person}
              timeZone={timeZone}
            />
          )}
          {approvals.ok && <TablePaginationBar page={approvals.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
