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
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordProblem } from '@/components/data-display/record-problem';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { BorrowerLimit } from '@/modules/lending/capital/components/borrower-limit';
import { CapitalTable } from '@/modules/lending/capital/components/capital-table';
import { CAPITAL_PATH, viewsCapital } from '@/modules/lending/capital/capital-rules';
import {
  getCurrentCapital,
  listCapital,
  readLegalShares,
} from '@/modules/lending/capital/capital-service';
import { DECISION_STATUSES, parseDecisionStatus } from '@/modules/lending/lending-decision';

export const metadata: Metadata = { title: 'Core capital' };

interface CoreCapitalPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** What the society owns, and so the most that one member may owe it. */
export default async function CoreCapitalPage({ searchParams }: CoreCapitalPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!viewsCapital(holder)) return <RecordProblem subject="Core capital" problem={null} />;
  const status = parseDecisionStatus(params.get('status'));
  const [figures, current, shares, timeZone] = await Promise.all([
    load(listCapital({ ...parsePaging(params, 20), status })),
    load(getCurrentCapital()),
    readLegalShares(holder),
    getOrganisationTimeZone(),
  ]);
  if (!figures.ok) return <RecordProblem subject="Core capital" problem={figures.problem} />;
  const { items, page } = figures.value;
  const lastPage = lastPageIfPastEnd(page);
  if (lastPage !== null) {
    redirect(hrefWith(CAPITAL_PATH, params, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  const people = await resolveUserNames(items.map((item) => item.proposedBy));
  return (
    <PageStack>
      {current.ok ? (
        <BorrowerLimit figure={current.value.inUse} shares={shares} />
      ) : (
        <ErrorState problem={current.problem} />
      )}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={timeZone}
            resultLabel={`${page.totalItems} ${page.totalItems === 1 ? 'figure' : 'figures'}`}
            fields={[
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: 'All statuses',
                options: DECISION_STATUSES.map((value) => ({ value, label: humanizeEnum(value) })),
              },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {items.length > 0 ? (
              <CapitalTable figures={items} people={people} />
            ) : (
              <EmptyState
                title="No core capital"
                description={
                  status === undefined
                    ? 'Add the figure of your latest accounts or return. Someone else approves it.'
                    : 'No figures match this filter.'
                }
              />
            )}
            <TablePaginationBar page={page} />
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </PageStack>
  );
}
