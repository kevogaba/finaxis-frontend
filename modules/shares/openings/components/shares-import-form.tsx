'use client';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import {
  BranchTotals,
  DetailImportForm,
} from '@/modules/accounting/opening-balances/components/detail-import-form';
import { importMemberShares } from '../opening-shares-actions';
import type { OpeningShareImport } from '../opening-shares-contract';
import { overCapSentence, SHARES_CSV_HEADER, sharesProblemMessage } from '../opening-shares-csv';
import { openingSharesPath } from '../opening-shares-rules';

type BranchNames = Readonly<Record<string, string>>;

/** What the batch would total with the file, and who would hold more than the law allows. */
function Outcome({
  report,
  branchNames,
}: {
  report: OpeningShareImport;
  branchNames: BranchNames;
}) {
  return (
    <Box sx={{ display: 'grid', gap: 3 }}>
      {report.overCapCount > 0 && <Alert severity="warning">{overCapSentence(report)}</Alert>}
      {!report.capChecked && (
        <Alert severity="info">
          Nobody was checked against the most one member may hold, because the regulatory pack
          doesn&apos;t state it yet.
        </Alert>
      )}
      <BranchTotals
        heading="With this file, members' shares total:"
        totals={report.totals}
        branchNames={branchNames}
      />
    </Box>
  );
}

interface SharesImportFormProps {
  batchId: string;
  branchNames: BranchNames;
  contextOrganisationId: string;
}

/** A file of members' shares: choose it, check it, then load it. */
export function SharesImportForm({
  batchId,
  branchNames,
  contextOrganisationId,
}: SharesImportFormProps) {
  return (
    <DetailImportForm
      batchId={batchId}
      header={SHARES_CSV_HEADER}
      templateName="members-shares-template.csv"
      loadLabel="Load members' shares"
      leaveHref={openingSharesPath(batchId)}
      action={importMemberShares}
      messageOf={sharesProblemMessage}
      outcome={(report) => <Outcome report={report} branchNames={branchNames} />}
      contextOrganisationId={contextOrganisationId}
    />
  );
}
