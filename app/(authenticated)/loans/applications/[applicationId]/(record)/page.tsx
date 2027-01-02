import Alert from '@mui/material/Alert';
import { EmptyState } from '@/components/data-display/empty-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { readApplicationForTab } from '@/modules/lending/applications/application-page';
import {
  checklist,
  readyToSend,
  stagesNow,
  takingPart,
} from '@/modules/lending/applications/application-rules';
import { getPapers } from '@/modules/lending/applications/application-service';
import { Checklist } from '@/modules/lending/applications/components/checklist';
import { PeopleTable, StageTable } from '@/modules/lending/applications/components/review-tables';
import { readPeople } from '@/modules/members/changes/change-people';
import { getStanding } from '@/modules/members/kyc/kyc-service';

/** A draft's checklist; then the steps of the review and who took part. */
export default async function ApplicationPage({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  const { applicationId } = await params;
  const page = await readApplicationForTab(applicationId);
  if (page === null) return null; // the layout says why
  const { detail, application, acts, profile } = page;
  const draft = application.status === 'DRAFT';
  const parts = takingPart(detail);
  const [papers, standing, people, timeZone] = await Promise.all([
    draft ? load(getPapers(applicationId)) : null,
    draft ? load(getStanding(application.memberId)) : null,
    readPeople(
      parts.map(({ by }) => by),
      profile,
    ),
    getOrganisationTimeZone(),
  ]);
  const items = draft
    ? checklist(
        application,
        papers?.ok ? papers.value.documents : null,
        standing?.ok ? standing.value : null,
      )
    : null;
  const stages = stagesNow(detail);
  return (
    <PageStack>
      {application.statusReason !== null && (
        <Alert severity={draft ? 'warning' : 'info'}>
          {draft ? `Sent back: ${application.statusReason}` : application.statusReason}
        </Alert>
      )}
      {items && (
        <SectionCard
          title="Before it is sent for review"
          description={
            readyToSend(items)
              ? 'Nothing that has to be there is missing.'
              : 'What is marked as missing has to be there first. The papers can follow only while this is a draft.'
          }
        >
          <Checklist items={items} edits={acts.edit} />
        </SectionCard>
      )}
      {(!draft || stages.length > 0) && (
        <SectionCard
          title="Steps"
          description={
            application.round > 1 ? `Sent for review ${application.round} times.` : undefined
          }
        >
          {stages.length === 0 ? (
            <EmptyState title="No steps" description="This was never sent for review." />
          ) : (
            <StageTable stages={stages} timeZone={timeZone} />
          )}
        </SectionCard>
      )}
      <SectionCard title="Who took part">
        <PeopleTable
          parts={parts}
          currencyCode={application.currencyCode}
          person={people}
          timeZone={timeZone}
        />
      </SectionCard>
    </PageStack>
  );
}
