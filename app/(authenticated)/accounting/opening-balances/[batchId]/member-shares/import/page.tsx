import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { PageStack } from '@/components/data-display/page-stack';
import { getBranchIndex } from '@/lib/api/lookups';
import { OpeningDetailFormPage } from '@/modules/accounting/opening-balances/components/opening-detail-form-page';
import { DetailCsvGuide } from '@/modules/accounting/opening-balances/components/detail-csv-guide';
import { SharesImportForm } from '@/modules/shares/openings/components/shares-import-form';
import { SHARES_CSV_COLUMNS, SHARES_CSV_NOTES } from '@/modules/shares/openings/opening-shares-csv';
import { backToShares } from '@/modules/shares/openings/opening-shares-rules';

export const metadata: Metadata = { title: "Load members' shares" };

interface LoadMemberSharesPageProps {
  params: Promise<{ batchId: string }>;
}

/** The file page: check it, see what it would total, then load it. */
export default async function LoadMemberSharesPage({ params }: LoadMemberSharesPageProps) {
  const { batchId } = await params;
  return (
    <OpeningDetailFormPage
      batchId={batchId}
      back={backToShares(batchId)}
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
            <DetailCsvGuide columns={SHARES_CSV_COLUMNS} notes={SHARES_CSV_NOTES} />
          </PageStack>
        );
      }}
    </OpeningDetailFormPage>
  );
}
