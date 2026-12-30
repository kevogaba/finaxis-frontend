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
import { getBranchIndexResult } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { RECEIPT_VIEW, viewsReceipts } from '@/modules/payments/payments-permissions';
import { LAST_DAY } from '@/modules/payments/receipts/receive-form';
import { readToday } from '@/modules/payments/receipts/receipt-service';
import { knownAccounts } from '@/modules/payments/statements/statement-service';
import { UnidentifiedTable } from '@/modules/payments/unidentified/components/unidentified-table';
import { ITEM_STATUSES } from '@/modules/payments/unidentified/unidentified-contract';
import { parseItemQuery } from '@/modules/payments/unidentified/unidentified-query';
import {
  ITEM_LABELS,
  SCOPED_ITEMS_NOTE,
  UNIDENTIFIED_PATH,
} from '@/modules/payments/unidentified/unidentified-rules';
import { listItems, withReceipts } from '@/modules/payments/unidentified/unidentified-service';

export const metadata: Metadata = { title: 'Unidentified money' };

interface UnidentifiedPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Money that came in and nobody recognises, at the branches the reader may view. */
export default async function UnidentifiedPage({ searchParams }: UnidentifiedPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseItemQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  // The section's layout says so to a reader without them.
  if (!viewsReceipts(holder)) return null;
  const today = await readToday();
  const [items, branches, accounts] = await Promise.all([
    // What is late can't be told without today's date: say so, never call everything late.
    query.late && !today.ok ? today : load(listItems(query, today.ok ? today.value : null)),
    getBranchIndexResult(),
    knownAccounts(holder),
  ]);
  if (items.ok) {
    const page = lastPageIfPastEnd(items.value.page);
    if (page !== null) {
      redirect(hrefWith(UNIDENTIFIED_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const rows = await withReceipts(items.ok ? items.value.items : []);
  const scoped = !canTenantWide(holder, RECEIPT_VIEW);
  const branchOptions = withAppliedBranch(
    viewableBranchOptions(holder, RECEIPT_VIEW, branches.entries),
    query.branchId ?? null,
  );
  const notes = [
    scoped && SCOPED_ITEMS_NOTE,
    branches.capped && 'Only the first 500 branches are listed in the Branch filter.',
  ].filter((note): note is string => typeof note === 'string');
  const fields: ToolbarField[] = [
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
    // What was settled is never late.
    ...(query.status === 'OPEN'
      ? [
          {
            kind: 'select' as const,
            name: 'late',
            label: 'Last day',
            allLabel: 'Any',
            options: [{ value: '1', label: 'Already passed' }],
          },
        ]
      : []),
    {
      kind: 'select',
      name: 'status',
      label: 'Status',
      allLabel: ITEM_LABELS.OPEN,
      options: ITEM_STATUSES.filter((value) => value !== 'OPEN').map((value) => ({
        value,
        label: ITEM_LABELS[value],
      })),
    },
  ];
  const total = items.ok ? items.value.page.totalItems : 0;
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone="UTC"
          resultLabel={items.ok ? `${String(total)} ${total === 1 ? 'payment' : 'payments'}` : ''}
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
          {!items.ok ? (
            items.problem.code === 'forbidden' && query.branchId !== undefined ? (
              <EmptyState
                title="You don't have access to this branch's money."
                description="Choose one of your branches in the Branch filter, or clear it."
              />
            ) : (
              <ErrorState problem={items.problem} />
            )
          ) : rows.length === 0 ? (
            <EmptyState
              title="No unidentified money"
              description={
                query.branchId !== undefined || query.late || query.status !== 'OPEN'
                  ? 'Nothing matches these filters.'
                  : 'Everything that came in has an owner.'
              }
            />
          ) : (
            <UnidentifiedTable
              rows={rows}
              accountName={accounts.name}
              today={today.ok ? today.value : LAST_DAY}
            />
          )}
          {items.ok && <TablePaginationBar page={items.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
