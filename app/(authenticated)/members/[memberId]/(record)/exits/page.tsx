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
import { DEPOSITS_AT_EXIT, settleLinks } from '@/modules/deposits/leaving/leaving-rules';
import { accountFamilies } from '@/modules/deposits/deposits-permissions';
import { loanSettleLinks } from '@/modules/lending/offsets/offset-rules';
import { readPeople } from '@/modules/members/changes/change-people';
import {
  CompletionCard,
  EvidenceCard,
  ExitCard,
  MemberExitsTable,
  NomineesToCallCard,
  peopleOf,
  WithdrawalsCard,
} from '@/modules/members/exits/components/exit-cards';
import { exitsHref } from '@/modules/members/exits/exit-query';
import { completesExits, exitNote, mayAddEvidence } from '@/modules/members/exits/exit-rules';
import {
  getLatestExit,
  listMemberExits,
  readExitSwitch,
} from '@/modules/members/exits/exit-service';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { holdsDocumentView } from '@/modules/members/record/documents-rules';
import { getMember } from '@/modules/members/record/member-record-service';
import { DEFAULT_REGISTER_PAGE_SIZE } from '@/modules/members/register/member-query';

/** How this member leaves: the open exit first, then every one there was. */
export default async function MemberExitsTab({
  params,
  searchParams,
}: {
  params: Promise<{ memberId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { memberId } = await params;
  const paging = parsePaging(toSearchParams(await searchParams), DEFAULT_REGISTER_PAGE_SIZE);
  const [member, exits, latest, timeZone, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(listMemberExits(memberId, paging)),
    load(getLatestExit(memberId)),
    getOrganisationTimeZone(),
    getCurrentContextProfile(),
  ]);
  if (!member.ok) return null; // the layout renders the failure
  if (!exits.ok) {
    return (
      <Paper>
        <MemberReadProblem problem={exits.problem} />
      </Paper>
    );
  }
  const { items, page } = exits.value;
  const last = lastPageIfPastEnd(page);
  if (last !== null) {
    redirect(`${exitsHref(memberId)}${toQueryString({ page: last, size: paging.size })}`);
  }
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const userId = profile?.user_id;
  const open = latest.ok && latest.value?.status === 'REQUESTED' ? latest.value : null;
  const person = await readPeople(peopleOf(open ? [open, ...items] : items), profile);
  const people = { person, timeZone };
  const note =
    open &&
    exitNote(open, member.value, userId, holder, await readExitSwitch(open, userId, holder));
  return (
    <PageStack>
      {!latest.ok && (
        <SectionCard
          title="Open exit"
          description="Until this can be read, an open exit can't be acted on here."
        >
          <MemberReadProblem problem={latest.problem} />
        </SectionCard>
      )}
      {note && (
        <Alert severity="info" role="note">
          {note}
        </Alert>
      )}
      {open && (
        <>
          <ExitCard exit={open} {...people} />
          <EvidenceCard
            exit={open}
            adds={mayAddEvidence(open, member.value, holder)}
            opens={holdsDocumentView(holder, member.value.homeBranchId)}
          />
          <CompletionCard
            exit={open}
            links={[...loanSettleLinks(open, holder), ...settleLinks(open, holder)]}
            {...(accountFamilies(holder).length > 0 && { effect: DEPOSITS_AT_EXIT })}
          />
          <WithdrawalsCard exit={open} {...people} />
        </>
      )}
      {latest.ok && latest.value && (
        <NomineesToCallCard exit={latest.value} completes={completesExits(member.value, holder)} />
      )}
      <SectionCard title="Exits">
        {items.length === 0 ? (
          <EmptyState
            title="No exits"
            description="Nobody has recorded that this member is leaving."
          />
        ) : (
          <>
            <MemberExitsTable exits={items} {...people} />
            <TablePaginationBar page={page} />
          </>
        )}
      </SectionCard>
    </PageStack>
  );
}
