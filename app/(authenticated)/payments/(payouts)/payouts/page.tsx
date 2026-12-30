import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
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
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import NextLink from '@/components/navigation/next-link';
import { viewableBranchOptions, withAppliedBranch } from '@/lib/api/branch-options';
import { load } from '@/lib/api/load';
import { getBranchIndexResult, getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { PAYOUT_VIEW, viewsPayouts } from '@/modules/payments/payments-permissions';
import { PayoutTable } from '@/modules/payments/payouts/components/payout-table';
import { PAYOUT_CHANNELS, PAYOUT_STATUSES } from '@/modules/payments/payouts/payout-contract';
import {
  isFiltered,
  parsePayoutQuery,
  PAYOUT_NUMBER_MAX,
} from '@/modules/payments/payouts/payout-query';
import {
  PAYOUT_CHANNEL_LABELS,
  PAYOUT_LABELS,
  PAYOUTS_PATH,
  SCOPED_PAYOUTS_NOTE,
} from '@/modules/payments/payouts/payout-rules';
import { listPayouts } from '@/modules/payments/payouts/payout-service';

export const metadata: Metadata = { title: 'Payouts' };

interface PayoutsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Money owed to members of the branches the reader may view, and what became of it. */
export default async function PayoutsPage({ searchParams }: PayoutsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parsePayoutQuery(params);
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  // The section's layout says so to a reader without it.
  if (!viewsPayouts(holder)) return null;
  const [payouts, branches, timeZone] = await Promise.all([
    load(listPayouts(query)),
    getBranchIndexResult(),
    getOrganisationTimeZone(),
  ]);
  if (payouts.ok) {
    const page = lastPageIfPastEnd(payouts.value.page);
    if (page !== null) {
      redirect(hrefWith(PAYOUTS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = payouts.ok ? payouts.value.items : [];
  const members = await readMembers(
    [...items.map(({ memberId }) => memberId), ...(query.memberId ? [query.memberId] : [])],
    holder,
  );
  const scoped = !canTenantWide(holder, PAYOUT_VIEW);
  const branchOptions = withAppliedBranch(
    viewableBranchOptions(holder, PAYOUT_VIEW, branches.entries),
    query.branchId ?? null,
  );
  const notes = [
    scoped && SCOPED_PAYOUTS_NOTE,
    branches.capped && 'Only the first 500 branches are listed in the Branch filter.',
  ].filter((note): note is string => typeof note === 'string');
  const fields: ToolbarField[] = [
    {
      kind: 'search',
      name: 'payout_number',
      label: 'Payout number',
      placeholder: 'The whole number',
      maxLength: PAYOUT_NUMBER_MAX,
    },
    {
      kind: 'select',
      name: 'channel',
      label: 'Paid by',
      allLabel: 'Every way',
      options: PAYOUT_CHANNELS.map((value) => ({ value, label: PAYOUT_CHANNEL_LABELS[value] })),
    },
    {
      kind: 'select',
      name: 'status',
      label: 'Status',
      allLabel: 'All statuses',
      options: PAYOUT_STATUSES.map((value) => ({ value, label: PAYOUT_LABELS[value] })),
    },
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
  ];
  const total = payouts.ok ? payouts.value.page.totalItems : 0;
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={payouts.ok ? `${String(total)} ${total === 1 ? 'payout' : 'payouts'}` : ''}
          fields={fields}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {query.memberId !== undefined && (
            <Box sx={{ px: 4, pt: 3 }}>
              <Alert severity="info" role="note">
                Only the payouts of {members.get(query.memberId)?.displayName ?? 'one member'} are
                shown.{' '}
                <Link component={NextLink} href={PAYOUTS_PATH} underline="always">
                  Show everybody’s
                </Link>
              </Alert>
            </Box>
          )}
          {notes.length > 0 && (
            <Box sx={{ display: 'grid', gap: 1.5, px: 4, py: 3 }}>
              {notes.map((note) => (
                <Alert key={note} severity="info" role="note">
                  {note}
                </Alert>
              ))}
            </Box>
          )}
          {!payouts.ok ? (
            payouts.problem.code === 'forbidden' && query.branchId !== undefined ? (
              <EmptyState
                title="You don't have access to this branch's payouts."
                description="Choose one of your branches in the Branch filter, or clear it."
              />
            ) : (
              <ErrorState problem={payouts.problem} />
            )
          ) : items.length === 0 ? (
            <EmptyState
              title="No payouts"
              description={
                isFiltered(query)
                  ? 'No payouts match these filters.'
                  : 'Money a member is owed shows here as soon as it is released.'
              }
            />
          ) : (
            <PayoutTable payouts={items} members={members} timeZone={timeZone} />
          )}
          {payouts.ok && <TablePaginationBar page={payouts.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
