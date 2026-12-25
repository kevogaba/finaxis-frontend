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
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { viewableBranchOptions, withAppliedBranch } from '@/lib/api/branch-options';
import { load } from '@/lib/api/load';
import { getBranchIndexResult, getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith } from '@/lib/api/query-string';
import { MEMBER_TYPES } from '@/modules/administration/bylaws/bylaw-contract';
import { MEMBER_VIEW } from '../../members-permissions';
import type { MemberListQuery } from '../member-query';
import { countLabel, memberTypeLabel, SCOPED_MEMBERS_NOTE, type MemberNoun } from '../member-rules';
import { listMembers } from '../member-service';
import { MemberDirectoryTable } from './member-directory-table';

const TYPE_FILTER: ToolbarField = {
  kind: 'select',
  name: 'member_type',
  label: 'Type',
  allLabel: 'All types',
  options: MEMBER_TYPES.map((value) => ({ value, label: memberTypeLabel(value) })),
};

interface MemberListProps {
  /** The page's own address, and its search parameters as they came. */
  path: string;
  params: URLSearchParams;
  query: MemberListQuery;
  noun: MemberNoun;
  /** Shown before the Type and Branch filters. */
  filters?: readonly ToolbarField[];
  /** What an unfiltered list says when it is empty. */
  empty: { title: string; description: string; scoped: string };
  /** For a list of applications: the day each row shows. */
  since?: 'started' | 'submitted';
  /** Whether one of `filters` is applied. */
  filtered?: boolean;
}

/** One page of members in one status, with the Branch filter: the Register's list and the
 * Applications'. */
export async function MemberList({
  path,
  params,
  query,
  noun,
  filters = [],
  empty,
  since,
  filtered = false,
}: MemberListProps) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  // `employer.view` alone opens the workspace, and reads no member.
  if (!canAnywhere(holder, MEMBER_VIEW)) {
    return (
      <Paper>
        <ForbiddenState />
      </Paper>
    );
  }
  const [members, index, timeZone] = await Promise.all([
    load(listMembers(query)),
    getBranchIndexResult(),
    since === undefined ? undefined : getOrganisationTimeZone(),
  ]);

  if (members.ok) {
    const redirectPage = lastPageIfPastEnd(members.value.page);
    if (redirectPage !== null) {
      redirect(hrefWith(path, params, { page: redirectPage === 0 ? null : String(redirectPage) }));
    }
  }

  const scoped = !canTenantWide(holder, MEMBER_VIEW);
  const branchOptions = withAppliedBranch(
    viewableBranchOptions(holder, MEMBER_VIEW, index.entries),
    query.branchId ?? null,
  );
  const fields: ToolbarField[] = [
    ...filters,
    TYPE_FILTER,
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
  ];
  const branchRefused =
    !members.ok && members.problem.code === 'forbidden' && query.branchId !== undefined;

  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone="UTC"
          resultLabel={members.ok ? countLabel(members.value.page.totalItems, noun, scoped) : ''}
          fields={fields}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {scoped && (
            <Box sx={{ px: 4, py: 3 }}>
              <Alert severity="info" role="note">
                {SCOPED_MEMBERS_NOTE}
              </Alert>
            </Box>
          )}
          {index.capped && (
            <Box sx={{ px: 4, py: 3 }}>
              <Alert severity="info" role="note">
                Only the first 500 branches are listed in the Branch filter.
              </Alert>
            </Box>
          )}
          {!members.ok ? (
            branchRefused ? (
              <EmptyState
                title="You don't have access to this branch's members."
                description="Choose one of your branches in the Branch filter, or clear it."
              />
            ) : (
              <ErrorState problem={members.problem} />
            )
          ) : members.value.items.length === 0 ? (
            <EmptyState
              title={empty.title}
              description={
                query.branchId !== undefined || query.memberType !== undefined || filtered
                  ? `No ${noun.many} match these filters.`
                  : scoped
                    ? empty.scoped
                    : empty.description
              }
            />
          ) : (
            <MemberDirectoryTable
              members={members.value.items}
              applications={since && timeZone ? { since, timeZone } : undefined}
            />
          )}
          {members.ok && <TablePaginationBar page={members.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
