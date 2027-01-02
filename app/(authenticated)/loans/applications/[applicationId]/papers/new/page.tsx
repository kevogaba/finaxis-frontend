import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { RecordProblem, RecordProblemPage } from '@/components/data-display/record-problem';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { readApplicationForTab } from '@/modules/lending/applications/application-page';
import { PAPER_LABELS } from '@/modules/lending/applications/application-rules';
import { getPapers } from '@/modules/lending/applications/application-service';
import { PaperForm } from '@/modules/lending/applications/components/paper-form';

export const metadata: Metadata = { title: 'Add a paper' };

interface AddPaperPageProps {
  params: Promise<{ applicationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One more file for an application, of a kind that can be added where it is now. */
export default async function AddPaperPage({ params, searchParams }: AddPaperPageProps) {
  const { applicationId } = await params;
  if (!UUID_PATTERN.test(applicationId)) notFound();
  const wanted = toSearchParams(await searchParams).get('type');
  const page = await readApplicationForTab(applicationId);
  if (!page?.acts.papers.length) {
    return (
      <RecordProblemPage
        eyebrow="Loans · Application"
        title="Add a paper"
        problem={null}
        description="Papers are added while an application is written down or reviewed, in the member's home branch."
      />
    );
  }
  const papers = await load(getPapers(applicationId));
  return (
    <>
      <PageHeader eyebrow={`Loans · Application ${page.application.number}`} title="Add a paper" />
      {papers.ok ? (
        <SectionCard title="The paper">
          <PaperForm
            applicationId={applicationId}
            rowVersion={papers.value.rowVersion}
            options={page.acts.papers.map((value) => ({ value, label: PAPER_LABELS[value] }))}
            type={page.acts.papers.find((type) => type === wanted) ?? ''}
            contextOrganisationId={page.context.organization.id}
          />
        </SectionCard>
      ) : (
        <RecordProblem subject="The papers" problem={papers.problem} />
      )}
    </>
  );
}
