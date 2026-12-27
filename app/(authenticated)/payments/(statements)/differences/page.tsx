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
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { DifferenceTable } from '@/modules/payments/differences/components/difference-table';
import { PROBLEMS } from '@/modules/payments/differences/difference-contract';
import { parseDifferenceQuery } from '@/modules/payments/differences/difference-query';
import { DIFFERENCES_PATH, PROBLEM_LABELS } from '@/modules/payments/differences/difference-rules';
import { listDifferences, withSubjects } from '@/modules/payments/differences/difference-service';
import { viewsStatements } from '@/modules/payments/payments-permissions';
import { businessToday } from '@/modules/payments/receipts/receipt-service';
import { knownAccounts } from '@/modules/payments/statements/statement-service';

export const metadata: Metadata = { title: 'Differences' };

interface DifferencesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** What the statements and the books don't agree on, the oldest first. */
export default async function DifferencesPage({ searchParams }: DifferencesPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseDifferenceQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  // The section's layout says so to a reader without them.
  if (!viewsStatements(holder)) return null;
  const [differences, accounts, timeZone, today] = await Promise.all([
    load(listDifferences(query)),
    knownAccounts(holder),
    getOrganisationTimeZone(),
    businessToday(),
  ]);
  if (differences.ok) {
    const page = lastPageIfPastEnd(differences.value.page);
    if (page !== null) {
      redirect(hrefWith(DIFFERENCES_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const rows = await withSubjects(differences.ok ? differences.value.items : [], holder);
  const total = differences.ok ? differences.value.page.totalItems : 0;
  const settled = query.status === 'RESOLVED';
  const fields: ToolbarField[] = [
    ...(accounts.items.length > 0
      ? [
          {
            kind: 'select' as const,
            name: 'settlement_account_id',
            label: 'Account',
            allLabel: accounts.truncated ? 'All accounts (100 listed)' : 'All accounts',
            options: accounts.items.map(({ id, name }) => ({ value: id, label: name })),
          },
        ]
      : []),
    {
      kind: 'select',
      name: 'reason',
      label: 'Problem',
      allLabel: 'All problems',
      options: PROBLEMS.map((value) => ({ value, label: PROBLEM_LABELS[value] })),
    },
    {
      kind: 'select',
      name: 'status',
      label: 'Status',
      allLabel: 'To settle',
      options: [{ value: 'RESOLVED', label: 'Settled' }],
    },
  ];
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={
            differences.ok ? `${String(total)} ${total === 1 ? 'difference' : 'differences'}` : ''
          }
          fields={fields}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {!differences.ok ? (
            <ErrorState problem={differences.problem} />
          ) : rows.length === 0 ? (
            <EmptyState
              title="No differences"
              description={
                query.accountId !== undefined || query.problem !== undefined || settled
                  ? 'No differences match these filters.'
                  : 'The statements and your records agree.'
              }
            />
          ) : (
            <DifferenceTable
              rows={rows}
              account={(accountId) => ({
                name: accounts.name(accountId),
                currencyCode:
                  accounts.items.find(({ id }) => id === accountId)?.currencyCode ?? null,
              })}
              today={today}
              settled={settled}
            />
          )}
          {differences.ok && <TablePaginationBar page={differences.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
