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
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { carriesForward } from '@/modules/payments/carry-forward/carry-rules';
import { carriedToday } from '@/modules/payments/carry-forward/carry-service';
import { LeaveForTomorrow } from '@/modules/payments/carry-forward/components/leave-for-tomorrow';
import { viewsStatements } from '@/modules/payments/payments-permissions';
import { readToday } from '@/modules/payments/receipts/receipt-service';
import { CoverageTable } from '@/modules/payments/statements/components/coverage-table';
import { StatementTable } from '@/modules/payments/statements/components/statement-table';
import { STATEMENT_STATUSES } from '@/modules/payments/statements/statement-contract';
import { parseStatementQuery } from '@/modules/payments/statements/statement-query';
import {
  STATEMENT_STATUS_LABELS,
  STATEMENTS_PATH,
} from '@/modules/payments/statements/statement-rules';
import {
  COVERED_ACCOUNTS,
  knownAccounts,
  listStatements,
  readCoverage,
} from '@/modules/payments/statements/statement-service';

export const metadata: Metadata = { title: 'Statements' };

interface StatementsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Which accounts still owe a statement today, and every file that was imported. */
export default async function StatementsPage({ searchParams }: StatementsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseStatementQuery(params);
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  // The section's layout says so to a reader without them.
  if (!viewsStatements(holder)) return null;
  const [statements, accounts, timeZone, today] = await Promise.all([
    load(listStatements(query)),
    knownAccounts(holder),
    getOrganisationTimeZone(),
    readToday(),
  ]);
  if (statements.ok) {
    const page = lastPageIfPastEnd(statements.value.page);
    if (page !== null) {
      redirect(hrefWith(STATEMENTS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const [coverage, carried] = await Promise.all([
    readCoverage(
      query.accountId === undefined
        ? accounts
        : { ...accounts, items: accounts.items.filter(({ id }) => id === query.accountId) },
      today.ok ? today.value : null,
    ),
    today.ok ? carriedToday(today.value) : null,
  ]);
  const left = new Set(
    (carried?.ok ? carried.value : [])
      .filter(({ subject }) => subject.kind === 'STATEMENT')
      .map(({ subject }) => subject.id),
  );
  const contextOrganisationId = selected.context.organization.id;
  const items = statements.ok ? statements.value.items : [];
  const total = statements.ok ? statements.value.page.totalItems : 0;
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
      name: 'status',
      label: 'Status',
      allLabel: 'All statuses',
      options: STATEMENT_STATUSES.map((value) => ({
        value,
        label: STATEMENT_STATUS_LABELS[value],
      })),
    },
  ];
  return (
    <PageStack>
      {(coverage.rows.length > 0 || coverage.unseen || accounts.problem !== null) && (
        <SectionCard
          title="Accounts today"
          description={`The day can’t end while one of these has no statement for it, unless somebody gives the reason.${
            coverage.more
              ? ` Only the first ${String(COVERED_ACCOUNTS)} accounts are shown: choose another under Account below to see it here.`
              : ''
          }${
            coverage.unseen
              ? ' The institution has more than 100 accounts, and only the first 100 were looked through.'
              : ''
          }`}
        >
          {accounts.problem !== null && <ErrorState problem={accounts.problem} />}
          {coverage.rows.length > 0 && !today.ok && <ErrorState problem={today.problem} />}
          {coverage.rows.length > 0 && carried?.ok === false && (
            <ErrorState problem={carried.problem} />
          )}
          {coverage.rows.length > 0 && (
            <CoverageTable
              rows={coverage.rows}
              left={left}
              leave={
                // Without what was left today, nobody can say what still has to be.
                carriesForward(holder) && carried?.ok
                  ? ({ id, name }) => (
                      <LeaveForTomorrow
                        subject={{ kind: 'STATEMENT', id }}
                        name={`The statement of ${name}`}
                        contextOrganisationId={contextOrganisationId}
                      />
                    )
                  : undefined
              }
            />
          )}
        </SectionCard>
      )}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={timeZone}
            resultLabel={
              statements.ok ? `${String(total)} ${total === 1 ? 'statement' : 'statements'}` : ''
            }
            fields={fields}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {!statements.ok ? (
              <ErrorState problem={statements.problem} />
            ) : items.length === 0 ? (
              <EmptyState
                title="No statements"
                description={
                  query.accountId !== undefined || query.status !== undefined
                    ? 'No statements match these filters.'
                    : 'Nothing has been imported yet.'
                }
              />
            ) : (
              <StatementTable statements={items} accountName={accounts.name} timeZone={timeZone} />
            )}
            {statements.ok && <TablePaginationBar page={statements.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </PageStack>
  );
}
