import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { PageStack } from '@/components/data-display/page-stack';
import { getBranchIndex } from '@/lib/api/lookups';
import { OpeningSharesFormPage } from '@/modules/shares/openings/components/opening-shares-form-page';
import { SharesCsvGuide } from '@/modules/shares/openings/components/shares-csv-guide';
import { SharesImportForm } from '@/modules/shares/openings/components/shares-import-form';

export const metadata: Metadata = { title: "Load members' shares" };

interface LoadMemberSharesPageProps {
  params: Promise<{ batchId: string }>;
}

/** The file page: check it, see what it would total, then load it. */
export default async function LoadMemberSharesPage({ params }: LoadMemberSharesPageProps) {
  const { batchId } = await params;
  return (
    <OpeningSharesFormPage
      batchId={batchId}
      title="Load members' shares"
      description="Fill in the template with one row for each member and product. The file is checked before anything is loaded, and the batch stays a draft."
    >
      {async ({ batch, organisationId }) => {
        const branches = await getBranchIndex();
        return (
          <PageStack>
            <Paper sx={{ p: { xs: 3, md: 4.5 } }}>
              <SharesImportForm
                batchId={batch.id}
                branchNames={Object.fromEntries([...branches].map(([id, { name }]) => [id, name]))}
                contextOrganisationId={organisationId}
              />
            </Paper>
            <SharesCsvGuide />
          </PageStack>
        );
      }}
    </OpeningSharesFormPage>
  );
}
