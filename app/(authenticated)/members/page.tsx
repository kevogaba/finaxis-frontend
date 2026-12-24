import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { viewableBranchOptions, withAppliedBranch } from '@/lib/api/branch-options';
import { load } from '@/lib/api/load';
import { getBranchIndexResult } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { shortId } from '@/lib/format';
import { membersWorkspace } from '@/modules/members/members-module';
import { MEMBER_VIEW } from '@/modules/members/members-permissions';
import { MemberDirectoryTable } from '@/modules/members/register/components/member-directory-table';
import { REGISTER_STATUSES } from '@/modules/members/register/member-contract';
import { parseRegisterQuery } from '@/modules/members/register/member-query';
import { registerCountLabel, SCOPED_MEMBERS_NOTE } from '@/modules/members/register/member-rules';
import { listMembers } from '@/modules/members/register/member-service';

export const metadata: Metadata = { title: 'Members register' };

const PATH = '/members';

interface RegisterPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The society's admitted members, one status at a time (Active first). The layout holds the gate. */
export default async function RegisterPage({ searchParams }: RegisterPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseRegisterQuery(params);
  const [members, selected, index] = await Promise.all([
    load(listMembers(query)),
    getCurrentContextProfile(),
    getBranchIndexResult(),
  ]);

  if (members.ok) {
    const redirectPage = lastPageIfPastEnd(members.value.page);
    if (redirectPage !== null) {
      redirect(hrefWith(PATH, params, { page: redirectPage === 0 ? null : String(redirectPage) }));
    }
  }

  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const scoped = !canTenantWide(holder, MEMBER_VIEW);
  const branchOptions = withAppliedBranch(
    viewableBranchOptions(holder, MEMBER_VIEW, index.entries),
    query.branchId ?? null,
  );
  const fields: ToolbarField[] = [
    {
      kind: 'select',
      name: 'status',
      label: 'Status',
      // The list always has one status, and Active is the one an address without it shows.
      allLabel: humanizeEnum('ACTIVE'),
      options: REGISTER_STATUSES.filter((status) => status !== 'ACTIVE').map((status) => ({
        value: status,
        label: humanizeEnum(status),
      })),
    },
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
    <>
      <PageHeader
        eyebrow={membersWorkspace.name}
        title="Register"
        description="The society's admitted members. Applications are not listed here until a member is admitted."
      />
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone="UTC"
            resultLabel={
              members.ok ? registerCountLabel(members.value.page.totalItems, scoped) : ''
            }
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
                title="No members"
                description={
                  query.branchId === undefined && query.status === 'ACTIVE'
                    ? scoped
                      ? 'No active member in the branches you can view.'
                      : 'No active member yet.'
                    : 'No members match these filters.'
                }
              />
            ) : (
              <MemberDirectoryTable
                rows={members.value.items.map((member) => ({
                  member,
                  branch:
                    index.entries.get(member.homeBranchId)?.name ??
                    `Branch ${shortId(member.homeBranchId)}`,
                }))}
              />
            )}
            {members.ok && <TablePaginationBar page={members.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
