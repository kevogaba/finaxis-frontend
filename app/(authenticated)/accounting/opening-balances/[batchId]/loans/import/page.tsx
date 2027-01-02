import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { PageStack } from '@/components/data-display/page-stack';
import { getBranchIndex } from '@/lib/api/lookups';
import { DetailCsvGuide } from '@/modules/accounting/opening-balances/components/detail-csv-guide';
import { OpeningDetailFormPage } from '@/modules/accounting/opening-balances/components/opening-detail-form-page';
import { LoanImportForm } from '@/modules/lending/openings/components/loan-import-form';
import { LOAN_CSV_COLUMNS, LOAN_CSV_NOTES } from '@/modules/lending/openings/loan-opening-csv';
import { backToOpeningLoans } from '@/modules/lending/openings/loan-opening-rules';

export const metadata: Metadata = { title: 'Load loans' };

interface LoadLoansPageProps {
  params: Promise<{ batchId: string }>;
}

/** The file page: check it, see what it adds up to, then load it. */
export default async function LoadLoansPage({ params }: LoadLoansPageProps) {
  const { batchId } = await params;
  return (
    <OpeningDetailFormPage
      batchId={batchId}
      back={backToOpeningLoans(batchId)}
      title="Load loans"
      description="Fill in the template with one row for each loan. The file is checked before anything is loaded, and the batch stays a draft."
    >
      {async ({ batch, organisationId }) => {
        const branches = await getBranchIndex();
        return (
          <PageStack>
            <Paper sx={{ p: { xs: 3, md: 4.5 } }}>
              <LoanImportForm
                batchId={batch.id}
                branchNames={Object.fromEntries([...branches].map(([id, { name }]) => [id, name]))}
                contextOrganisationId={organisationId}
              />
            </Paper>
            <DetailCsvGuide columns={LOAN_CSV_COLUMNS} notes={LOAN_CSV_NOTES} />
          </PageStack>
        );
      }}
    </OpeningDetailFormPage>
  );
}
