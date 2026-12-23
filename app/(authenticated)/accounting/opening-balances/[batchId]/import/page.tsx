import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { OpeningCsvGuide } from '@/modules/accounting/opening-balances/components/opening-csv-guide';
import { OpeningImportForm } from '@/modules/accounting/opening-balances/components/opening-import-form';
import {
  canPrepareOpeningBalances,
  openingActionState,
} from '@/modules/accounting/opening-balances/opening-rules';
import {
  isOpeningBatchNotFound,
  readOpeningBatch,
} from '@/modules/accounting/opening-balances/opening-service';

export const metadata: Metadata = { title: 'Import opening balances' };

const NOT_A_DRAFT =
  'Only a draft can be changed. One waiting for approval has to be rejected first.';

interface ImportOpeningLinesPageProps {
  params: Promise<{ batchId: string }>;
}

/** The CSV import's page: its maker replaces a draft's lines with a file. */
export default async function ImportOpeningLinesPage({ params }: ImportOpeningLinesPageProps) {
  const { batchId } = await params;
  if (!UUID_PATTERN.test(batchId)) notFound();
  const framed = (content: ReactNode) => (
    <>
      <PageHeader
        eyebrow="Accounting · Opening balances"
        title="Import CSV"
        description="Fill in the template with one line for each account and branch that has a balance. The batch stays a draft."
      />
      {content}
    </>
  );
  const refused = (content: ReactNode) =>
    framed(
      <Paper sx={{ p: 6, display: 'grid', gap: 3 }}>
        {content}
        <Typography>
          <NextLink href={`/accounting/opening-balances/${batchId}`}>
            Back to the opening balances
          </NextLink>
        </Typography>
      </Paper>,
    );

  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  if (!resolved || !canPrepareOpeningBalances(permissionHolder(resolved.profile))) {
    return framed(
      <Paper>
        <ForbiddenState />
      </Paper>,
    );
  }
  const read = await load(readOpeningBatch(batchId));
  if (!read.ok) {
    if (isOpeningBatchNotFound(read.problem.code)) notFound();
    return refused(<ErrorState problem={read.problem} />);
  }
  const batch = read.value;
  if (batch.status !== 'DRAFT') return refused(<Typography>{NOT_A_DRAFT}</Typography>);
  const state = openingActionState(batch, 'importLines', resolved.profile.user_id);
  if (!state.allowed) return refused(<Typography>{state.reason}</Typography>);

  return framed(
    <Box sx={{ display: 'grid', gap: 3 }}>
      <Paper sx={{ p: { xs: 3, md: 4.5 } }}>
        <OpeningImportForm
          batchId={batch.id}
          rowVersion={batch.rowVersion}
          lineCount={batch.lineCount ?? 0}
          contextOrganisationId={resolved.context.organization.id}
        />
      </Paper>
      <OpeningCsvGuide />
    </Box>,
  );
}
