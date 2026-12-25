import { notFound, redirect } from 'next/navigation';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { toQueryString, toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { identifierInSentence } from '@/modules/members/applications/readiness-rules';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { getMember, getMemberIdentifiers } from '@/modules/members/record/member-record-service';
import { DEFAULT_REGISTER_PAGE_SIZE } from '@/modules/members/register/member-query';
import { IdentityChecksTable } from '@/modules/members/verification/components/identity-checks-table';
import { listIdentityChecks } from '@/modules/members/verification/verification-service';

/** Every check of one of the member's numbers. The number itself is on the tab. */
export default async function IdentityChecksPage({
  params,
  searchParams,
}: {
  params: Promise<{ memberId: string; identifierId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { memberId, identifierId } = await params;
  if (!UUID_PATTERN.test(identifierId)) notFound();
  const paging = parsePaging(toSearchParams(await searchParams), DEFAULT_REGISTER_PAGE_SIZE);
  const [member, numbers, checks, timeZone, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(getMemberIdentifiers(memberId)),
    load(listIdentityChecks(memberId, identifierId, paging)),
    getOrganisationTimeZone(),
    getCurrentContextProfile(),
  ]);
  if (!member.ok) return null; // the layout renders the failure
  if (!checks.ok) {
    if (checks.problem.code === 'resource_not_found') notFound();
    return (
      <Paper>
        <MemberReadProblem problem={checks.problem} />
      </Paper>
    );
  }
  const tab = `/members/${memberId}/identity`;
  const { items, page } = checks.value;
  const last = lastPageIfPastEnd(page);
  if (last !== null) {
    redirect(`${tab}/${identifierId}${toQueryString({ page: last, size: paging.size })}`);
  }
  const type = numbers.ok
    ? numbers.value.identifiers.find(({ id }) => id === identifierId)?.type
    : undefined;
  const me = selected.kind === 'resolved' ? selected.profile.user_id : null;
  const others = items.flatMap(({ verifiedBy }) => (verifiedBy === me ? [] : [verifiedBy]));
  const names = new Map(await resolveUserNames(others));
  if (me) names.set(me, 'You');
  return (
    <SectionCard
      title={type ? `Checks of the ${identifierInSentence(type)}` : 'Checks'}
      actions={
        <Button component={NextLink} href={tab} size="small">
          Back to identity and contacts
        </Button>
      }
    >
      {items.length === 0 ? (
        <EmptyState
          title="Not checked yet"
          description="Somebody other than who started the application checks it against its document."
        />
      ) : (
        <>
          <IdentityChecksTable checks={items} actorNames={names} timeZone={timeZone} />
          <TablePaginationBar page={page} />
        </>
      )}
    </SectionCard>
  );
}
