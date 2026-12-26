import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readPeople } from '@/modules/members/changes/change-people';
import { ExitQueueTable } from '@/modules/members/exits/components/exit-cards';
import { EXIT_KINDS, EXITS_PATH, parseExitQuery } from '@/modules/members/exits/exit-query';
import { exitKindLabel } from '@/modules/members/exits/exit-rules';
import { listQueuedExits } from '@/modules/members/exits/exit-service';
import { membersWorkspace } from '@/modules/members/members-module';
import { MEMBER_VIEW } from '@/modules/members/members-permissions';
import { countLabel, SCOPED_MEMBERS_NOTE } from '@/modules/members/register/member-rules';

export const metadata: Metadata = { title: 'Exits' };

const EMPTY = {
  REQUESTED: 'No member is leaving.',
  COMPLETED: 'No exit was completed.',
  WITHDRAWN: 'No exit was withdrawn.',
};

/** Who is leaving, the first to take effect first, and who left. */
export default async function MemberExitsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = toSearchParams(await searchParams);
  const query = parseExitQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const header = (
    <PageHeader
      eyebrow={membersWorkspace.name}
      title="Exits"
      description="Members who are leaving, and those who left. An exit is completed on the member’s own page."
    />
  );
  if (!canAnywhere(holder, MEMBER_VIEW)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }
  const [exits, timeZone] = await Promise.all([
    load(listQueuedExits(query)),
    getOrganisationTimeZone(),
  ]);
  if (exits.ok) {
    const page = lastPageIfPastEnd(exits.value.page);
    if (page !== null) {
      redirect(hrefWith(EXITS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = exits.ok ? exits.value.items : [];
  const person = await readPeople(
    items.map(({ requestedBy }) => requestedBy),
    profile,
  );
  const scoped = !canTenantWide(holder, MEMBER_VIEW);
  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={timeZone}
            resultLabel={
              exits.ok
                ? countLabel(exits.value.page.totalItems, { one: 'exit', many: 'exits' }, scoped)
                : ''
            }
            fields={[
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: 'Leaving',
                options: [
                  { value: 'COMPLETED', label: 'Completed' },
                  { value: 'WITHDRAWN', label: 'Withdrawn' },
                ],
              },
              {
                kind: 'select',
                name: 'kind',
                label: 'Why they leave',
                allLabel: 'Any reason',
                options: EXIT_KINDS.map((kind) => ({
                  value: kind,
                  label: exitKindLabel(kind),
                })),
              },
              ...(query.status === 'REQUESTED'
                ? [
                    {
                      kind: 'select' as const,
                      name: 'waiting',
                      label: 'Waiting for',
                      allLabel: 'Anything',
                      options: [{ value: 'withdrawal', label: 'A withdrawal to be decided' }],
                    },
                  ]
                : []),
            ]}
          />
          <ListNavigationProgress />
          {scoped && (
            <Box sx={{ px: 4, pt: 3 }}>
              <Alert severity="info">{SCOPED_MEMBERS_NOTE}</Alert>
            </Box>
          )}
          <ListBusyRegion>
            {!exits.ok ? (
              <ErrorState problem={exits.problem} />
            ) : items.length === 0 ? (
              <EmptyState title="No exits" description={EMPTY[query.status]} />
            ) : (
              <ExitQueueTable exits={items} person={person} timeZone={timeZone} />
            )}
            {exits.ok && <TablePaginationBar page={exits.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
