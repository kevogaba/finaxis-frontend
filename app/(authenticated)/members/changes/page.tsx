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
import {
  CHANGE_STATUSES,
  CHANGES_PATH,
  parseChangeQuery,
} from '@/modules/members/changes/change-query';
import { CHANGE_STATUS_LABELS } from '@/modules/members/changes/change-rules';
import { listQueuedChanges } from '@/modules/members/changes/change-service';
import { ChangeQueueTable } from '@/modules/members/changes/components/change-tables';
import { membersWorkspace } from '@/modules/members/members-module';
import { MEMBER_VIEW } from '@/modules/members/members-permissions';
import { countLabel, SCOPED_MEMBERS_NOTE } from '@/modules/members/register/member-rules';

export const metadata: Metadata = { title: 'Member changes' };

const EMPTY = {
  PENDING: 'No change is waiting for a decision.',
  APPROVED: 'No change was approved yet.',
  REJECTED: 'No change was rejected.',
  WITHDRAWN: 'No change was withdrawn.',
};

/** The changes proposed to admitted members, those that wait for a second person first. */
export default async function MemberChangesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = toSearchParams(await searchParams);
  const query = parseChangeQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const header = (
    <PageHeader
      eyebrow={membersWorkspace.name}
      title="Changes"
      description="What was proposed to change on a member's record. Somebody other than who proposed it approves it."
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
  const [changes, timeZone] = await Promise.all([
    load(listQueuedChanges(query)),
    getOrganisationTimeZone(),
  ]);
  if (changes.ok) {
    const page = lastPageIfPastEnd(changes.value.page);
    if (page !== null) {
      redirect(hrefWith(CHANGES_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = changes.ok ? changes.value.items : [];
  const person = await readPeople(
    items.map(({ proposedBy }) => proposedBy),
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
              changes.ok
                ? countLabel(
                    changes.value.page.totalItems,
                    { one: 'change', many: 'changes' },
                    scoped,
                  )
                : ''
            }
            fields={[
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: CHANGE_STATUS_LABELS.PENDING,
                options: CHANGE_STATUSES.filter((status) => status !== 'PENDING').map((status) => ({
                  value: status,
                  label: CHANGE_STATUS_LABELS[status],
                })),
              },
            ]}
          />
          <ListNavigationProgress />
          {scoped && (
            <Box sx={{ px: 4, pt: 3 }}>
              <Alert severity="info">{SCOPED_MEMBERS_NOTE}</Alert>
            </Box>
          )}
          <ListBusyRegion>
            {!changes.ok ? (
              <ErrorState problem={changes.problem} />
            ) : items.length === 0 ? (
              <EmptyState title="No changes" description={EMPTY[query.status]} />
            ) : (
              <ChangeQueueTable changes={items} person={person} timeZone={timeZone} />
            )}
            {changes.ok && <TablePaginationBar page={changes.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
