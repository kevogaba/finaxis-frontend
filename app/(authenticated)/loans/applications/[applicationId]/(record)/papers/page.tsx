import Button from '@mui/material/Button';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { readApplicationForTab } from '@/modules/lending/applications/application-page';
import {
  addPaperPath,
  PAPER_LABELS,
  PAPERS_MAX,
} from '@/modules/lending/applications/application-rules';
import { getPapers } from '@/modules/lending/applications/application-service';
import { PaperActions } from '@/modules/lending/applications/components/paper-actions';
import { PaperTable } from '@/modules/lending/applications/components/review-tables';
import { readPeople } from '@/modules/members/changes/change-people';

/** The files of the application. Opening one is recorded. */
export default async function ApplicationPapersPage({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  const { applicationId } = await params;
  const page = await readApplicationForTab(applicationId);
  if (page === null) return null; // the layout says why
  const { application, acts, profile, context } = page;
  const [papers, timeZone] = await Promise.all([
    load(getPapers(applicationId)),
    getOrganisationTimeZone(),
  ]);
  if (!papers.ok) {
    return (
      <SectionCard title="Papers">
        <ErrorState problem={papers.problem} />
      </SectionCard>
    );
  }
  const { documents, mayOpen, rowVersion } = papers.value;
  const people = await readPeople(
    documents.map(({ addedBy }) => addedBy),
    profile,
  );
  const adds = acts.papers.length > 0 && documents.length < PAPERS_MAX;
  return (
    <SectionCard
      title="Papers"
      description={
        mayOpen
          ? 'Each time somebody opens a paper, it is recorded.'
          : 'You can see what is attached. Opening a paper needs the permission to view what applicants earn and owe.'
      }
      actions={
        adds ? (
          <Button component={NextLink} href={addPaperPath(applicationId)} variant="outlined">
            Add paper
          </Button>
        ) : undefined
      }
    >
      {documents.length === 0 ? (
        <EmptyState title="No papers" description="Nothing is attached to this application yet." />
      ) : (
        <PaperTable
          papers={documents}
          person={people}
          timeZone={timeZone}
          rowActions={({ id, type }) =>
            mayOpen || acts.edit ? (
              <PaperActions
                applicationId={applicationId}
                memberId={application.memberId}
                rowVersion={rowVersion}
                documentId={id}
                name={PAPER_LABELS[type]}
                opens={mayOpen}
                removes={acts.edit}
                contextOrganisationId={context.organization.id}
              />
            ) : null
          }
        />
      )}
    </SectionCard>
  );
}
