import type { Metadata } from 'next';
import Alert from '@mui/material/Alert';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { CapitalEvidenceForm } from '@/modules/shares/dividends/components/dividend-forms';
import { readDraft } from '@/modules/shares/dividends/dividend-draft';

const TITLE = 'Proof of capital';
export const metadata: Metadata = { title: TITLE };

export default async function CapitalEvidencePage({
  params,
}: {
  params: Promise<{ dividendId: string }>;
}) {
  const { dividendId } = await params;
  const read = await readDraft(dividendId, TITLE);
  if ('failure' in read) return read.failure;
  return (
    <>
      <PageHeader
        eyebrow="Shares · Dividends"
        title={TITLE}
        description="The statement that shows the society still has the capital it must keep after paying this dividend."
      />
      <PageStack>
        {read.dividend.evidenceAttached && (
          <Alert severity="warning">
            This takes the place of the file attached now, which is destroyed for good.
          </Alert>
        )}
        <SectionCard title="File">
          <CapitalEvidenceForm
            dividendId={dividendId}
            contextOrganisationId={read.contextOrganisationId}
          />
        </SectionCard>
      </PageStack>
    </>
  );
}
