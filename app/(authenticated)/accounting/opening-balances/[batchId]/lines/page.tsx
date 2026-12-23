import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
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
import { OpeningLinesEditor } from '@/modules/accounting/opening-balances/components/opening-lines-editor';
import {
  openingAccountOptions,
  openingBranchOptions,
} from '@/modules/accounting/opening-balances/opening-accounts';
import {
  canPrepareOpeningBalances,
  openingActionState,
} from '@/modules/accounting/opening-balances/opening-rules';
import {
  isOpeningBatchNotFound,
  readAllOpeningLines,
} from '@/modules/accounting/opening-balances/opening-service';

export const metadata: Metadata = { title: 'Edit opening balance lines' };

const NOT_A_DRAFT =
  'Only a draft can be changed. One waiting for approval has to be rejected first.';

interface EditOpeningLinesPageProps {
  params: Promise<{ batchId: string }>;
}

/**
 * The table editor's page. A save replaces every line, so the editor opens only on a complete read
 * of one version (`readAllOpeningLines`); anything less is refused here, with a way to try again.
 */
export default async function EditOpeningLinesPage({ params }: EditOpeningLinesPageProps) {
  const { batchId } = await params;
  if (!UUID_PATTERN.test(batchId)) notFound();
  const record = `/accounting/opening-balances/${batchId}`;
  const framed = (content: ReactNode) => (
    <>
      <PageHeader
        eyebrow="Accounting · Opening balances"
        title="Edit lines"
        description="Add a line for each account and branch that has a balance. Saving replaces every line and keeps the batch a draft."
      />
      {content}
    </>
  );
  const refused = (content: ReactNode) =>
    framed(
      <Paper sx={{ p: 6, display: 'grid', gap: 3 }}>
        {content}
        <Typography>
          <NextLink href={record}>Back to the opening balances</NextLink>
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

  const read = await load(readAllOpeningLines(batchId));
  if (!read.ok) {
    if (isOpeningBatchNotFound(read.problem.code)) notFound();
    return refused(
      <>
        <ErrorState problem={read.problem} />
        <Typography>
          Every line has to load before you can edit, because saving replaces them all.
        </Typography>
      </>,
    );
  }
  if (!read.value.complete) {
    return refused(
      <Alert severity="warning">
        These opening balances changed while the lines were loading, so they can&apos;t be edited
        yet. <NextLink href={`${record}/lines`}>Load the lines again</NextLink>
      </Alert>,
    );
  }
  const { batch, lines } = read.value;
  if (batch.status !== 'DRAFT') return refused(<Typography>{NOT_A_DRAFT}</Typography>);
  const state = openingActionState(batch, 'editLines', resolved.profile.user_id);
  if (!state.allowed) return refused(<Typography>{state.reason}</Typography>);

  const [accounts, branches] = await Promise.all([
    load(openingAccountOptions(lines.map((line) => line.accountId))),
    openingBranchOptions(
      lines.map((line) => line.branchId).filter((id): id is string => id !== null),
      resolved.profile,
    ),
  ]);
  if (!accounts.ok) return refused(<ErrorState problem={accounts.problem} />);

  return framed(
    <OpeningLinesEditor
      // A new version remounts the editor, so "Reload the lines" shows the newer set and a save
      // can't send the old lines under the new version.
      key={batch.rowVersion}
      batchId={batch.id}
      rowVersion={batch.rowVersion}
      functionalCurrency={batch.functionalCurrencyCode}
      initialLines={lines}
      accounts={accounts.value.options}
      accountsTruncated={accounts.value.truncated}
      branches={branches}
      contextOrganisationId={resolved.context.organization.id}
    />,
  );
}
