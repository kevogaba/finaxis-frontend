import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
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
import { getBranchIndexResult, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { shortId } from '@/lib/format';
import { paymentsWorkspace } from '@/modules/payments/payments-module';
import { TILL_VIEW, viewsTills } from '@/modules/payments/payments-permissions';
import { TillTable } from '@/modules/payments/tills/components/till-table';
import { TILL_STATUSES } from '@/modules/payments/tills/till-contract';
import { parseTillQuery } from '@/modules/payments/tills/till-query';
import {
  isLive,
  managesTills,
  SCOPED_TILLS_NOTE,
  TILL_STATUS_LABELS,
  TILLS_PATH,
} from '@/modules/payments/tills/till-rules';
import { latestSessions, listTills } from '@/modules/payments/tills/till-service';

export const metadata: Metadata = { title: 'Tills and cash' };

interface TillsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Every till and vault of the branches the reader may view, and who holds each now. */
export default async function TillsPage({ searchParams }: TillsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseTillQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const header = (
    <PageHeader
      eyebrow={paymentsWorkspace.name}
      title="Tills and cash"
      description="Where each branch keeps its cash, and who holds it now."
      actions={
        managesTills(holder) && (
          <HeaderActions
            subject="tills and cash"
            primary={{ id: 'new-till', label: 'New till', href: `${TILLS_PATH}/new` }}
          />
        )
      }
    />
  );
  if (!viewsTills(holder)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }
  const [tills, branches] = await Promise.all([load(listTills(query)), getBranchIndexResult()]);
  if (tills.ok) {
    const page = lastPageIfPastEnd(tills.value.page);
    if (page !== null) {
      redirect(hrefWith(TILLS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = tills.ok ? tills.value.items : [];
  const sessions = await latestSessions(items);
  const people = await resolveUserNames(
    [...sessions.values()].flatMap((session) =>
      session && isLive(session) ? [session.tellerId] : [],
    ),
  );
  const scoped = !canTenantWide(holder, TILL_VIEW);
  const branchOptions = withAppliedBranch(
    viewableBranchOptions(holder, TILL_VIEW, branches.entries),
    query.branchId ?? null,
  );
  const notes = [
    scoped && SCOPED_TILLS_NOTE,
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
    {
      kind: 'select',
      name: 'status',
      label: 'Status',
      allLabel: 'All statuses',
      options: TILL_STATUSES.map((value) => ({ value, label: TILL_STATUS_LABELS[value] })),
    },
  ];
  const total = tills.ok ? tills.value.page.totalItems : 0;
  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone="UTC"
            resultLabel={tills.ok ? `${String(total)} ${total === 1 ? 'till' : 'tills'}` : ''}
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
            {!tills.ok ? (
              tills.problem.code === 'forbidden' && query.branchId !== undefined ? (
                <EmptyState
                  title="You don't have access to this branch's tills."
                  description="Choose one of your branches in the Branch filter, or clear it."
                />
              ) : (
                <ErrorState problem={tills.problem} />
              )
            ) : items.length === 0 ? (
              <EmptyState
                title="No tills"
                description={
                  query.status !== undefined || query.branchId !== undefined
                    ? 'No tills match these filters.'
                    : managesTills(holder)
                      ? 'Add the vault of each branch first, then a till for each teller.'
                      : 'No till has been added yet.'
                }
              />
            ) : (
              <TillTable
                tills={items}
                sessions={sessions}
                people={people}
                branchLabel={(id) => branches.entries.get(id)?.name ?? `Branch ${shortId(id)}`}
              />
            )}
            {tills.ok && <TablePaginationBar page={tills.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
