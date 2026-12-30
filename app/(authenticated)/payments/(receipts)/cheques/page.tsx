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
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { viewableBranchOptions, withAppliedBranch } from '@/lib/api/branch-options';
import { load } from '@/lib/api/load';
import { getBranchIndexResult, getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { ChequeTable } from '@/modules/payments/cheques/components/cheque-table';
import { RECEIVED_STATUSES } from '@/modules/payments/cheques/cheque-contract';
import { parseChequeQuery } from '@/modules/payments/cheques/cheque-query';
import {
  CHEQUE_STATUS_LABELS,
  CHEQUES_PATH,
  SCOPED_CHEQUES_NOTE,
} from '@/modules/payments/cheques/cheque-rules';
import { listReceivedCheques } from '@/modules/payments/cheques/cheque-service';
import { RECEIPT_VIEW, viewsReceipts } from '@/modules/payments/payments-permissions';

export const metadata: Metadata = { title: 'Cheques received' };

interface ChequesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The cheques members paid with, at the branches the reader may view. */
export default async function ChequesPage({ searchParams }: ChequesPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseChequeQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  // The section's layout says so to a reader without them.
  if (!viewsReceipts(holder)) return null;
  const [cheques, branches, timeZone] = await Promise.all([
    load(listReceivedCheques(query)),
    getBranchIndexResult(),
    getOrganisationTimeZone(),
  ]);
  if (cheques.ok) {
    const page = lastPageIfPastEnd(cheques.value.page);
    if (page !== null) {
      redirect(hrefWith(CHEQUES_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = cheques.ok ? cheques.value.items : [];
  const members = await readMembers(
    items.map(({ memberId }) => memberId).filter((id) => id !== null),
    holder,
  );
  const scoped = !canTenantWide(holder, RECEIPT_VIEW);
  const branchOptions = withAppliedBranch(
    viewableBranchOptions(holder, RECEIPT_VIEW, branches.entries),
    query.branchId ?? null,
  );
  const notes = [
    scoped && SCOPED_CHEQUES_NOTE,
    branches.capped && 'Only the first 500 branches are listed in the Branch filter.',
  ].filter((note): note is string => typeof note === 'string');
  const fields: ToolbarField[] = [
    {
      kind: 'select',
      name: 'status',
      label: 'Status',
      allLabel: 'All statuses',
      options: RECEIVED_STATUSES.map((value) => ({ value, label: CHEQUE_STATUS_LABELS[value] })),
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
  const total = cheques.ok ? cheques.value.page.totalItems : 0;
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={cheques.ok ? `${String(total)} ${total === 1 ? 'cheque' : 'cheques'}` : ''}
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
          {!cheques.ok ? (
            cheques.problem.code === 'forbidden' && query.branchId !== undefined ? (
              <EmptyState
                title="You don't have access to this branch's cheques."
                description="Choose one of your branches in the Branch filter, or clear it."
              />
            ) : (
              <ErrorState problem={cheques.problem} />
            )
          ) : items.length === 0 ? (
            <EmptyState
              title="No cheques"
              description={
                query.status === undefined && query.branchId === undefined
                  ? 'A cheque a member pays with shows here as soon as it is recorded.'
                  : 'No cheques match these filters.'
              }
            />
          ) : (
            <ChequeTable cheques={items} members={members} timeZone={timeZone} />
          )}
          {cheques.ok && <TablePaginationBar page={cheques.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
