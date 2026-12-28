import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { toQueryString, toSearchParams } from '@/lib/api/query-string';
import { switchForOwn } from '@/modules/administration/settings/settings-service';
import { readPeople } from '@/modules/members/changes/change-people';
import { MemberReviewsTable } from '@/modules/members/kyc/components/kyc-review-tables';
import { kycReviewsHref } from '@/modules/members/kyc/kyc-query';
import { isOpenReview, kycNote, reviewBlock } from '@/modules/members/kyc/kyc-rules';
import {
  getLatestReview,
  getReviewReadiness,
  listMemberReviews,
} from '@/modules/members/kyc/kyc-service';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { getMember } from '@/modules/members/record/member-record-service';
import { DEFAULT_REGISTER_PAGE_SIZE } from '@/modules/members/register/member-query';

/** The member's periodic KYC reviews. The open one is acted on from the header. */
export default async function MemberKycReviewsTab({
  params,
  searchParams,
}: {
  params: Promise<{ memberId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { memberId } = await params;
  const paging = parsePaging(toSearchParams(await searchParams), DEFAULT_REGISTER_PAGE_SIZE);
  const [member, reviews, latest, timeZone, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(listMemberReviews(memberId, paging)),
    load(getLatestReview(memberId)), // cached too
    getOrganisationTimeZone(),
    getCurrentContextProfile(),
  ]);
  if (!member.ok) return null; // the layout renders the failure
  if (!reviews.ok) {
    return (
      <Paper>
        <MemberReadProblem problem={reviews.problem} />
      </Paper>
    );
  }
  const { items, page } = reviews.value;
  const last = lastPageIfPastEnd(page);
  if (last !== null) {
    redirect(`${kycReviewsHref(memberId)}${toQueryString({ page: last, size: paging.size })}`);
  }
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const person = await readPeople(
    items.flatMap(({ submittedBy, decidedBy }) => [submittedBy, decidedBy]),
    profile,
  );
  const open = latest.ok ? latest.value : null;
  const holder = permissionHolder(profile);
  const [secondPerson, readiness] = await Promise.all([
    switchForOwn(
      open?.status === 'PENDING_APPROVAL' && open.submittedBy === profile?.user_id,
      'kyc_reviews',
      holder,
    ),
    open && isOpenReview(open) ? load(getReviewReadiness(memberId)) : null, // cached too
  ]);
  // A change that waits has its own note.
  const block =
    open && readiness?.ok && member.value.pendingChangeId === null
      ? reviewBlock(readiness.value, open.status === 'DUE' ? 'submit' : 'approve')
      : null;
  const note = open && kycNote(open, member.value, profile?.user_id, holder, secondPerson);
  return (
    <PageStack>
      {!latest.ok && (
        <SectionCard
          title="Open review"
          description="Until this can be read, a review can't be submitted or decided here."
        >
          <MemberReadProblem problem={latest.problem} />
        </SectionCard>
      )}
      {readiness && !readiness.ok && (
        <SectionCard
          title="What the review still needs"
          description="This couldn’t be read, so something may still be missing. It is checked again when the review is submitted or approved."
        >
          <MemberReadProblem problem={readiness.problem} />
        </SectionCard>
      )}
      {open?.returnReason && (
        <Alert severity="warning" role="note">
          The last submission was returned: {open.returnReason}
        </Alert>
      )}
      {block && (
        <Alert severity="warning" role="note">
          This review can’t be {open?.status === 'DUE' ? 'submitted' : 'approved'} yet. {block}
        </Alert>
      )}
      {note && (
        <Alert severity="info" role="note">
          {note}
        </Alert>
      )}
      <SectionCard title="KYC reviews">
        {items.length === 0 ? (
          <EmptyState
            title="No KYC reviews"
            description="The regulatory pack says how often a member's details are checked again. Their first review shows here once it has a date."
          />
        ) : (
          <>
            <MemberReviewsTable reviews={items} person={person} timeZone={timeZone} />
            <TablePaginationBar page={page} />
          </>
        )}
      </SectionCard>
    </PageStack>
  );
}
