import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { toQueryString, toSearchParams } from '@/lib/api/query-string';
import { MemberHistoryTable } from '@/modules/members/record/components/member-history-table';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { getMember, listMemberTransitions } from '@/modules/members/record/member-record-service';
import { DEFAULT_REGISTER_PAGE_SIZE } from '@/modules/members/register/member-query';

/** Every step from application to today, with who took it and why. */
export default async function MemberHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ memberId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { memberId } = await params;
  const paging = parsePaging(toSearchParams(await searchParams), DEFAULT_REGISTER_PAGE_SIZE);
  const [member, history, timeZone, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(listMemberTransitions(memberId, paging)),
    getOrganisationTimeZone(),
    getCurrentContextProfile(),
  ]);
  if (!member.ok) return null; // the layout renders the failure
  if (!history.ok) {
    return (
      <Paper>
        <MemberReadProblem problem={history.problem} />
      </Paper>
    );
  }
  const { items, page } = history.value;
  const last = lastPageIfPastEnd(page);
  if (last !== null) {
    redirect(`/members/${memberId}/history${toQueryString({ page: last, size: paging.size })}`);
  }
  const me = selected.kind === 'resolved' ? selected.profile.user_id : null;
  const others = items.flatMap(({ actorId }) => (actorId && actorId !== me ? [actorId] : []));
  const names = new Map(await resolveUserNames(others));
  if (me) names.set(me, 'You');
  return (
    <SectionCard title="History">
      {items.length === 0 ? (
        <EmptyState
          title="Nothing has happened yet"
          description="Each step of the application, and of the membership after it, is kept here."
        />
      ) : (
        <>
          <MemberHistoryTable entries={items} actorNames={names} timeZone={timeZone} />
          <TablePaginationBar page={page} />
        </>
      )}
    </SectionCard>
  );
}
