import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { toQueryString, toSearchParams } from '@/lib/api/query-string';
import { formatInstant } from '@/lib/format';
import {
  ConsentHistoryTable,
  ConsentStandingTable,
} from '@/modules/members/consent/components/consent-tables';
import { consentBlock } from '@/modules/members/consent/consent-access';
import { consentStanding } from '@/modules/members/consent/consent-rules';
import { getMemberConsents } from '@/modules/members/consent/consent-service';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { getMember } from '@/modules/members/record/member-record-service';
import { redirect } from 'next/navigation';

const DEFAULT_HISTORY_SIZE = 10;

/** What the member agrees to, and every answer they ever gave. */
export default async function MemberConsentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ memberId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { memberId } = await params;
  const paging = parsePaging(toSearchParams(await searchParams), DEFAULT_HISTORY_SIZE);
  const [member, consents, timeZone, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(getMemberConsents(memberId, paging)),
    getOrganisationTimeZone(),
    getCurrentContextProfile(),
  ]);
  if (!member.ok) return null; // the layout renders the failure
  if (!consents.ok) {
    return (
      <Paper>
        <MemberReadProblem problem={consents.problem} />
      </Paper>
    );
  }
  const { current, history } = consents.value;
  const last = lastPageIfPastEnd(history.page);
  if (last !== null) {
    redirect(`/members/${memberId}/consents${toQueryString({ page: last, size: paging.size })}`);
  }
  const block = consentBlock(
    member.value,
    permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined),
  );
  const at = (instant: string) => {
    const { date, time } = formatInstant(instant, timeZone);
    return `${date}, ${time}`;
  };
  return (
    <PageStack>
      {block === 'select-branch' && (
        <Alert severity="info" role="note">
          To record an answer, choose this member&apos;s branch at the top of the page.
        </Alert>
      )}
      <SectionCard
        title="Consent now"
        description="No answer means no consent."
        actions={
          block === null && (
            <Button
              component={NextLink}
              href={`/members/${memberId}/consents/new`}
              variant="outlined"
              sx={{ minHeight: 44 }}
            >
              Record an answer
            </Button>
          )
        }
      >
        <ConsentStandingTable standing={consentStanding(current)} at={at} />
      </SectionCard>
      <SectionCard title="Every answer">
        {history.items.length === 0 ? (
          <EmptyState
            title="Nothing asked yet"
            description="Answers are kept here, newest first."
          />
        ) : (
          <>
            <ConsentHistoryTable entries={history.items} at={at} />
            <TablePaginationBar page={history.page} />
          </>
        )}
      </SectionCard>
    </PageStack>
  );
}
