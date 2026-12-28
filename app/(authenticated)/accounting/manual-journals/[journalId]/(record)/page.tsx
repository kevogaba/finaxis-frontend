import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { readFunctionalCurrency } from '@/modules/accounting/journals/account-options';
import { JournalHeaderFacts } from '@/modules/accounting/journals/components/journal-header-facts';
import { JournalLinesTable } from '@/modules/accounting/journals/components/journal-lines-table';
import {
  getManualJournal,
  resolveBranchNames,
} from '@/modules/accounting/journals/journal-service';

interface ManualJournalDetailsPageProps {
  params: Promise<{ journalId: string }>;
}

/**
 * The Details tab: the header facts, the status reason when the journal was returned or cancelled,
 * and the lines with their exact totals.
 */
export default async function ManualJournalDetailsPage({ params }: ManualJournalDetailsPageProps) {
  const { journalId } = await params;
  if (!UUID_PATTERN.test(journalId)) notFound();

  const selected = await getCurrentContextProfile();
  // The layout has already gated the record for a resolved holder.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);

  const journal = await load(getManualJournal(journalId));
  if (!journal.ok) {
    return (
      <Paper>
        <ErrorState problem={journal.problem} />
      </Paper>
    );
  }
  const record = journal.value;

  const [functionalCurrency, branchNames] = await Promise.all([
    readFunctionalCurrency(holder, 'when needed'),
    resolveBranchNames(record.branchId === null ? [] : [record.branchId], selected.profile),
  ]);
  const branchLabel =
    record.branchId === null
      ? 'All branches'
      : (branchNames.get(record.branchId) ?? `Branch ${shortId(record.branchId)}`);

  const reason =
    record.status === 'DRAFT' && record.statusReason
      ? `Returned with this reason: ${record.statusReason}`
      : record.status === 'CANCELLED' && record.statusReason
        ? `Cancelled with this reason: ${record.statusReason}`
        : null;

  return (
    <PageStack>
      {reason !== null && (
        <Alert severity="info" role="note">
          {reason}
        </Alert>
      )}
      <SectionCard title="Details">
        <JournalHeaderFacts
          journal={record}
          branchLabel={branchLabel}
          callerId={selected.profile.user_id}
        />
      </SectionCard>
      <SectionCard title="Lines">
        <Box sx={{ p: 4 }}>
          <JournalLinesTable lines={record.lines} functionalCurrency={functionalCurrency} />
        </Box>
      </SectionCard>
    </PageStack>
  );
}
