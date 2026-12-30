import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { CursorPaginationBar } from '@/components/data-display/cursor-pagination-bar';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { BRANCH_CURSOR_PAGE_SIZE, type BranchCursorQuery } from '@/lib/api/branch-cursor-query';
import { viewableBranchOptions, withAppliedBranch } from '@/lib/api/branch-options';
import { load } from '@/lib/api/load';
import { getBranchIndexResult } from '@/lib/api/lookups';
import { shortId } from '@/lib/format';
import { readMembers } from '../data-requests/request-service';

interface BehindListProps<Row extends { memberId: string }> {
  holder: PermissionHolder;
  /** The code that opens the list, held at any branch. */
  view: string;
  query: BranchCursorQuery;
  read: Promise<{ items: Row[]; nextCursor: string | null }>;
  /** What an empty list says of everybody, and of one branch. */
  nobody: { all: string; branch: string };
  table: (
    rows: readonly Row[],
    branchLabel: (branchId: string) => string,
    members: ReadonlyMap<string, { displayName: string }>,
  ) => ReactNode;
}

/**
 * The members behind with something their by-laws ask for, one cursor page at a time. The platform
 * works it out as it is read, looking through a bounded number of members for each page, so a page
 * may be empty and still have a next one. Server Component.
 */
export async function BehindList<Row extends { memberId: string }>({
  holder,
  view,
  query,
  read,
  nobody,
  table,
}: BehindListProps<Row>) {
  const [behind, branches] = await Promise.all([load(read), getBranchIndexResult()]);
  const items = behind.ok ? behind.value.items : [];
  const nextCursor = behind.ok ? behind.value.nextCursor : null;
  const members = await readMembers(
    items.map(({ memberId }) => memberId),
    holder,
  );
  const scoped = !canTenantWide(holder, view);
  const branchOptions = withAppliedBranch(
    viewableBranchOptions(holder, view, branches.entries),
    query.branchId,
  );
  const notes = [
    query.malformed && 'That page link is no longer valid, so the first page is shown.',
    scoped && 'Only members of branches you can view are shown.',
    branches.capped && 'Only the first 500 branches are listed in the Branch filter.',
  ].filter((note): note is string => typeof note === 'string');
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone="UTC"
          resultLabel={
            behind.ok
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
          {!behind.ok ? (
            behind.problem.code === 'forbidden' && query.branchId !== null ? (
              <EmptyState
                title="You don't have access to this branch's members."
                description="Choose one of your branches in the Branch filter, or clear it."
              />
            ) : (
              <ErrorState problem={behind.problem} />
            )
          ) : items.length > 0 ? (
            table(items, (id) => branches.entries.get(id)?.name ?? `Branch ${shortId(id)}`, members)
          ) : nextCursor !== null ? (
            <EmptyState
              title="Nobody behind so far"
              description="There are more members to check. Go to the next page to continue."
            />
          ) : query.cursor !== null ? (
            <EmptyState title="Nobody else is behind" description="This is the last page." />
          ) : (
            <EmptyState
              title="Nobody is behind"
              description={query.branchId === null ? nobody.all : nobody.branch}
            />
          )}
          {behind.ok && (
            <CursorPaginationBar
              nextCursor={nextCursor}
              shown={items.length}
              defaultSize={BRANCH_CURSOR_PAGE_SIZE}
              restart={query.malformed}
              sparse
            />
          )}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
