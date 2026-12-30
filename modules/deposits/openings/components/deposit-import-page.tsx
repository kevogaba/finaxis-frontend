import Paper from '@mui/material/Paper';
import { PageStack } from '@/components/data-display/page-stack';
import { getBranchIndex } from '@/lib/api/lookups';
import { DetailCsvGuide } from '@/modules/accounting/opening-balances/components/detail-csv-guide';
import { OpeningDetailFormPage } from '@/modules/accounting/opening-balances/components/opening-detail-form-page';
import type { DepositFamily } from '../../families';
import { DEPOSIT_CSV_COLUMNS, DEPOSIT_CSV_NOTES } from '../deposit-opening-csv';
import { backToOpenings, OPENING_WORDS } from '../deposit-opening-rules';
import { DepositImportForm } from './deposit-import-form';

/** The file page of a family: check it, see what it adds up to, then load it. */
export async function DepositImportPage({
  family,
  params,
}: {
  family: DepositFamily;
  params: Promise<{ batchId: string }>;
}) {
  const { batchId } = await params;
  return (
    <OpeningDetailFormPage
      batchId={batchId}
      back={backToOpenings(family, batchId)}
      title={OPENING_WORDS[family].load}
      description="Fill in the template with one row for each account. The file is checked before anything is loaded, and the batch stays a draft."
    >
      {async ({ batch, organisationId }) => {
        const branches = await getBranchIndex();
        return (
          <PageStack>
            <Paper sx={{ p: { xs: 3, md: 4.5 } }}>
              <DepositImportForm
                family={family}
                batchId={batch.id}
                branchNames={Object.fromEntries([...branches].map(([id, { name }]) => [id, name]))}
                contextOrganisationId={organisationId}
              />
            </Paper>
            <DetailCsvGuide
              columns={DEPOSIT_CSV_COLUMNS[family]}
              notes={DEPOSIT_CSV_NOTES[family]}
            />
          </PageStack>
        );
      }}
    </OpeningDetailFormPage>
  );
}
