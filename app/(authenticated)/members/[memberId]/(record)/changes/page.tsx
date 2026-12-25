import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { toQueryString, toSearchParams } from '@/lib/api/query-string';
import { readPeople } from '@/modules/members/changes/change-people';
import { listMemberChanges } from '@/modules/members/changes/change-service';
import { MemberChangesTable } from '@/modules/members/changes/components/change-tables';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { getMember } from '@/modules/members/record/member-record-service';
import { DEFAULT_REGISTER_PAGE_SIZE } from '@/modules/members/register/member-query';

/** Every change proposed to the member since they were admitted. */
export default async function MemberChangesTab({
  params,
  searchParams,
}: {
  params: Promise<{ memberId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { memberId } = await params;
  const paging = parsePaging(toSearchParams(await searchParams), DEFAULT_REGISTER_PAGE_SIZE);
  const [member, changes, timeZone, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(listMemberChanges(memberId, paging)),
    getOrganisationTimeZone(),
    getCurrentContextProfile(),
  ]);
  if (!member.ok) return null; // the layout renders the failure
  if (!changes.ok) {
    return (
      <Paper>
        <MemberReadProblem problem={changes.problem} />
      </Paper>
    );
  }
  const { items, page } = changes.value;
  const last = lastPageIfPastEnd(page);
  if (last !== null) {
    redirect(`/members/${memberId}/changes${toQueryString({ page: last, size: paging.size })}`);
  }
  const person = await readPeople(
    items.flatMap(({ proposedBy, decidedBy }) => [proposedBy, decidedBy]),
    selected.kind === 'resolved' ? selected.profile : undefined,
  );
  return (
    <SectionCard title="Changes">
      {items.length === 0 ? (
        <EmptyState
          title="No changes"
          description="What is proposed to change on this record is listed here, with who decided on it."
        />
      ) : (
        <>
          <MemberChangesTable changes={items} person={person} timeZone={timeZone} />
          <TablePaginationBar page={page} />
        </>
      )}
    </SectionCard>
  );
}
