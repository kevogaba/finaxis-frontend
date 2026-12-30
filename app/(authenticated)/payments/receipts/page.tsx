import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { viewableBranchOptions, withAppliedBranch } from '@/lib/api/branch-options';
import { load } from '@/lib/api/load';
import { getBranchIndexResult } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { RECEIPT_VIEW, viewsReceipts } from '@/modules/payments/payments-permissions';
import { ReceiptTable } from '@/modules/payments/receipts/components/receipt-table';
import { CHANNELS, RECEIPT_STATUSES } from '@/modules/payments/receipts/receipt-contract';
import {
  isFiltered,
  parseReceiptQuery,
  RECEIPT_NUMBER_MAX,
} from '@/modules/payments/receipts/receipt-query';
import {
  CHANNEL_LABELS,
  RECEIPT_STATUS_LABELS,
  RECEIVE_PATH,
  RECEIPTS_PATH,
  recordsReceipts,
  SCOPED_RECEIPTS_NOTE,
} from '@/modules/payments/receipts/receipt-rules';
import { employerNames, listReceipts } from '@/modules/payments/receipts/receipt-service';

export const metadata: Metadata = { title: 'Receipts' };

const TITLE = 'Receipts';

interface ReceiptsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** All money that came in at the branches the reader may view, whichever way it came. */
export default async function ReceiptsPage({ searchParams }: ReceiptsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseReceiptQuery(params);
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsReceipts(holder)) {
    return <PaymentsProblem section={TITLE} title={TITLE} problem={null} />;
  }
  const [receipts, branches] = await Promise.all([
    load(listReceipts(query)),
    getBranchIndexResult(),
  ]);
  if (receipts.ok) {
    const page = lastPageIfPastEnd(receipts.value.page);
    if (page !== null) {
      redirect(hrefWith(RECEIPTS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = receipts.ok ? receipts.value.items : [];
  const ids = (values: readonly (string | null)[]) => values.filter((id) => id !== null);
  const [members, employers] = await Promise.all([
    readMembers(ids(items.map(({ memberId }) => memberId)), holder),
    employerNames(ids(items.map(({ employerId }) => employerId)), holder),
  ]);
  const scoped = !canTenantWide(holder, RECEIPT_VIEW);
  const branchOptions = withAppliedBranch(
    viewableBranchOptions(holder, RECEIPT_VIEW, branches.entries),
    query.branchId ?? null,
  );
  const notes = [
    scoped && SCOPED_RECEIPTS_NOTE,
    branches.capped && 'Only the first 500 branches are listed in the Branch filter.',
  ].filter((note): note is string => typeof note === 'string');
  const fields: ToolbarField[] = [
    {
      kind: 'search',
      name: 'receipt_number',
      label: 'Receipt number',
      placeholder: 'The whole number',
      maxLength: RECEIPT_NUMBER_MAX,
    },
    {
      kind: 'select',
      name: 'channel',
      label: 'Came by',
      allLabel: 'Every way',
      options: CHANNELS.map((value) => ({ value, label: CHANNEL_LABELS[value] })),
    },
    {
      kind: 'select',
      name: 'status',
      label: 'Status',
      allLabel: 'All statuses',
      options: RECEIPT_STATUSES.map((value) => ({ value, label: RECEIPT_STATUS_LABELS[value] })),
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
    { kind: 'date', name: 'from', label: 'From' },
    { kind: 'date', name: 'to', label: 'To' },
  ];
  const total = receipts.ok ? receipts.value.page.totalItems : 0;
  return (
    <>
      <PageHeader
        eyebrow="Payments"
        title={TITLE}
        description="All money that came in, and what it paid."
        actions={
          recordsReceipts(holder) && (
            <HeaderActions
              subject="receipts"
              primary={{ id: 'record', label: 'Record money received', href: RECEIVE_PATH }}
            />
          )
        }
      />
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone="UTC"
            resultLabel={
              receipts.ok ? `${String(total)} ${total === 1 ? 'receipt' : 'receipts'}` : ''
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
            {!receipts.ok ? (
              receipts.problem.code === 'forbidden' && query.branchId !== undefined ? (
                <EmptyState
                  title="You don't have access to this branch's receipts."
                  description="Choose one of your branches in the Branch filter, or clear it."
                />
              ) : (
                <ErrorState problem={receipts.problem} />
              )
            ) : items.length === 0 ? (
              <EmptyState
                title="No receipts"
                description={
                  isFiltered(query)
                    ? 'No receipts match these filters.'
                    : 'Money shows here as soon as it is received.'
                }
              />
            ) : (
              <ReceiptTable receipts={items} names={{ members, employers }} />
            )}
            {receipts.ok && <TablePaginationBar page={receipts.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
