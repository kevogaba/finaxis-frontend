import type { Metadata } from 'next';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { CursorPaginationBar } from '@/components/data-display/cursor-pagination-bar';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { PageHeader } from '@/components/shell/page-header';
import { viewableBranchOptions, withAppliedBranch } from '@/lib/api/branch-options';
import { load } from '@/lib/api/load';
import { getBranchIndexResult } from '@/lib/api/lookups';
import { toSearchParams } from '@/lib/api/query-string';
import { shortId } from '@/lib/format';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { ShareArrearsTable } from '@/modules/shares/buildup/components/share-arrears-table';
import {
  DEFAULT_ARREARS_PAGE_SIZE,
  parseShareArrearsQuery,
} from '@/modules/shares/buildup/buildup-query';
import { SCOPED_ARREARS_NOTE } from '@/modules/shares/buildup/buildup-rules';
import { listShareArrears } from '@/modules/shares/buildup/buildup-service';
import { SHARE_ACCOUNT_VIEW, viewsShareAccounts } from '@/modules/shares/shares-permissions';

export const metadata: Metadata = { title: 'Behind on shares' };

interface BehindOnSharesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The members who are behind with their compulsory shares today, one cursor page at a time. */
export default async function BehindOnSharesPage({ searchParams }: BehindOnSharesPageProps) {
  const query = parseShareArrearsQuery(toSearchParams(await searchParams));
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const header = (
    <PageHeader
      eyebrow="Shares"
      title="Behind on shares"
      description="Members who have passed a date in the by-laws without paying what it asks for. They are written to automatically, once for each date missed."
    />
  );
  if (!viewsShareAccounts(holder)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }
  const [arrears, branches] = await Promise.all([
    load(listShareArrears(query)),
    getBranchIndexResult(),
  ]);
  const items = arrears.ok ? arrears.value.items : [];
  const nextCursor = arrears.ok ? arrears.value.nextCursor : null;
  const members = await readMembers(
    items.map(({ memberId }) => memberId),
    holder,
  );
  const scoped = !canTenantWide(holder, SHARE_ACCOUNT_VIEW);
  const branchOptions = withAppliedBranch(
    viewableBranchOptions(holder, SHARE_ACCOUNT_VIEW, branches.entries),
    query.branchId,
  );
  const notes = [
    query.malformed && 'That page link is no longer valid, so the first page is shown.',
    scoped && SCOPED_ARREARS_NOTE,
    branches.capped && 'Only the first 500 branches are listed in the Branch filter.',
  ].filter((note): note is string => typeof note === 'string');
  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone="UTC"
            resultLabel={
              arrears.ok
                ? `${String(items.length)} ${items.length === 1 ? 'member' : 'members'} on this page`
                : ''
            }
            fields={
              branchOptions.length === 0
                ? []
                : [
                    {
                      kind: 'select',
                      name: 'branch_id',
                      label: 'Branch',
                      allLabel: scoped ? 'All your branches' : 'All branches',
                      options: branchOptions,
                      clears: ['cursor', 'trail'],
                    },
                  ]
            }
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
            {!arrears.ok ? (
              arrears.problem.code === 'forbidden' && query.branchId !== null ? (
                <EmptyState
                  title="You don't have access to this branch's members."
                  description="Choose one of your branches in the Branch filter, or clear it."
                />
              ) : (
                <ErrorState problem={arrears.problem} />
              )
            ) : items.length > 0 ? (
              <ShareArrearsTable
                rows={items}
                members={members}
                branchLabel={(id) => branches.entries.get(id)?.name ?? `Branch ${shortId(id)}`}
              />
            ) : nextCursor !== null ? (
              // The platform looks through a bounded number of members for each page.
              <EmptyState
                title="Nobody behind so far"
                description="There are more members to check. Go to the next page to continue."
              />
            ) : query.cursor !== null ? (
              <EmptyState title="Nobody else is behind" description="This is the last page." />
            ) : (
              <EmptyState
                title="Nobody is behind"
                description={
                  query.branchId === null
                    ? 'Every member has paid what the by-laws ask for by today, or the by-laws set no date.'
                    : 'Every member of this branch has paid what the by-laws ask for by today.'
                }
              />
            )}
            {arrears.ok && (
              <CursorPaginationBar
                nextCursor={nextCursor}
                shown={items.length}
                defaultSize={DEFAULT_ARREARS_PAGE_SIZE}
                restart={query.malformed}
                sparse
              />
            )}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
