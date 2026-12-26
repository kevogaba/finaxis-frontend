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
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import { readPeople } from '@/modules/members/changes/change-people';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { getMember } from '@/modules/members/record/member-record-service';
import { DEFAULT_REGISTER_PAGE_SIZE } from '@/modules/members/register/member-query';
import { MemberStatusChangesTable } from '@/modules/members/status/components/status-tables';
import { statusChangesHref } from '@/modules/members/status/status-query';
import { statusNote } from '@/modules/members/status/status-rules';
import {
  getLatestStatusRequest,
  listMemberStatusRequests,
} from '@/modules/members/status/status-service';

/** Every time somebody asked to suspend this member, or to bring them back. The one that waits is
 * decided from the header. */
export default async function MemberStatusChangesTab({
  params,
  searchParams,
}: {
  params: Promise<{ memberId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { memberId } = await params;
  const paging = parsePaging(toSearchParams(await searchParams), DEFAULT_REGISTER_PAGE_SIZE);
  const [member, requests, latest, timeZone, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(listMemberStatusRequests(memberId, paging)),
    load(getLatestStatusRequest(memberId)), // cached too
    getOrganisationTimeZone(),
    getCurrentContextProfile(),
  ]);
  if (!member.ok) return null; // the layout renders the failure
  if (!requests.ok) {
    return (
      <Paper>
        <MemberReadProblem problem={requests.problem} />
      </Paper>
    );
  }
  const { items, page } = requests.value;
  const last = lastPageIfPastEnd(page);
  if (last !== null) {
    redirect(`${statusChangesHref(memberId)}${toQueryString({ page: last, size: paging.size })}`);
  }
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const userId = profile?.user_id;
  const person = await readPeople(
    items.flatMap(({ requestedBy, decidedBy }) => [requestedBy, decidedBy]),
    profile,
  );
  const open = latest.ok && latest.value?.status === 'PENDING' ? latest.value : null;
  const note =
    open &&
    statusNote(
      open,
      member.value,
      userId,
      holder,
      open.requestedBy === userId ? await readMakerCheckerSwitch('member_status', holder) : 'on',
    );
  return (
    <PageStack>
      {!latest.ok && (
        <SectionCard
          title="Request that waits"
          description="Until this can be read, a status change can't be asked for or decided here."
        >
          <MemberReadProblem problem={latest.problem} />
        </SectionCard>
      )}
      {note && (
        <Alert severity="info" role="note">
          {note}
        </Alert>
      )}
      <SectionCard title="Status changes">
        {items.length === 0 ? (
          <EmptyState
            title="No status changes"
            description="Nobody has asked to suspend this member, lift a suspension or reactivate them."
          />
        ) : (
          <>
            <MemberStatusChangesTable requests={items} person={person} timeZone={timeZone} />
            <TablePaginationBar page={page} />
          </>
        )}
      </SectionCard>
    </PageStack>
  );
}
