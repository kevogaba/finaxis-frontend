import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { RecordProblem } from '@/components/data-display/record-problem';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { CAPITAL_PATH, viewsCapital } from '@/modules/lending/capital/capital-rules';
import { InsiderTable } from '@/modules/lending/insiders/components/insider-table';
import { INSIDERS_PATH, viewsInsiders } from '@/modules/lending/insiders/insider-rules';
import { listInsiders } from '@/modules/lending/insiders/insider-service';
import { DECISION_STATUSES, parseDecisionStatus } from '@/modules/lending/lending-decision';
import { readMembers } from '@/modules/members/data-requests/request-service';

export const metadata: Metadata = { title: 'Insiders' };

interface InsidersPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Who stands close to the society: their own loans go to the board, and they never decide on them. */
export default async function InsidersPage({ searchParams }: InsidersPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!viewsInsiders(holder)) {
    // The menu names this page for both tabs.
    if (viewsCapital(holder)) redirect(CAPITAL_PATH);
    return <RecordProblem subject="Insiders" problem={null} />;
  }
  const status = parseDecisionStatus(params.get('status'));
  const [insiders, timeZone] = await Promise.all([
    load(listInsiders({ ...parsePaging(params, 20), status })),
    getOrganisationTimeZone(),
  ]);
  if (!insiders.ok) return <RecordProblem subject="Insiders" problem={insiders.problem} />;
  const { items, page } = insiders.value;
  const lastPage = lastPageIfPastEnd(page);
  if (lastPage !== null) {
    redirect(hrefWith(INSIDERS_PATH, params, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  const known = (ids: readonly (string | null)[]) => ids.filter((id) => id !== null);
  const [members, people] = await Promise.all([
    readMembers(known(items.flatMap((item) => [item.memberId, item.relatedToId])), holder),
    resolveUserNames(known(items.map((item) => item.userId))),
  ]);
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={`${page.totalItems} ${page.totalItems === 1 ? 'entry' : 'entries'}`}
          fields={[
            {
              kind: 'select',
              name: 'status',
              label: 'Status',
              allLabel: 'All statuses',
              options: DECISION_STATUSES.filter((value) => value !== 'SUPERSEDED').map((value) => ({
                value,
                label: humanizeEnum(value),
              })),
            },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {items.length > 0 ? (
            <InsiderTable insiders={items} members={members} people={people} />
          ) : (
            <EmptyState
              title="No insiders"
              description={
                status === undefined
                  ? 'Add board and committee members, managers, staff and their relatives who are members. The board decides on their loans.'
                  : 'No entries match this filter.'
              }
            />
          )}
          <TablePaginationBar page={page} />
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
