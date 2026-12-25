import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { toQueryString, toSearchParams } from '@/lib/api/query-string';
import { MEMBER_VIEW } from '@/modules/members/members-permissions';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { MandatesTable } from '@/modules/members/record/components/signatories-table';
import { getMember, listMandates } from '@/modules/members/record/member-record-service';
import { DEFAULT_REGISTER_PAGE_SIZE } from '@/modules/members/register/member-query';
import { isIndividual, SCOPED_MEMBERS_NOTE } from '@/modules/members/register/member-rules';

/** The joint accounts, groups and companies one person signs for. */
export default async function MemberSignsForPage({
  params,
  searchParams,
}: {
  params: Promise<{ memberId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { memberId } = await params;
  const paging = parsePaging(toSearchParams(await searchParams), DEFAULT_REGISTER_PAGE_SIZE);
  const [member, mandates, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(listMandates(memberId, paging)),
    getCurrentContextProfile(),
  ]);
  if (!member.ok) return null; // the layout renders the failure
  if (!isIndividual(member.value.memberType)) redirect(`/members/${memberId}`);
  if (!mandates.ok) {
    return (
      <Paper>
        <MemberReadProblem problem={mandates.problem} />
      </Paper>
    );
  }
  const { items, page } = mandates.value;
  const last = lastPageIfPastEnd(page);
  if (last !== null) {
    redirect(`/members/${memberId}/signs-for${toQueryString({ page: last, size: paging.size })}`);
  }
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  return (
    <SectionCard
      title="Signs for"
      description={canTenantWide(holder, MEMBER_VIEW) ? undefined : SCOPED_MEMBERS_NOTE}
    >
      {items.length === 0 ? (
        <EmptyState
          title="Signs for nobody else"
          description="The joint accounts, groups and companies this person acts for."
        />
      ) : (
        <>
          <MandatesTable mandates={items} />
          <TablePaginationBar page={page} />
        </>
      )}
    </SectionCard>
  );
}
