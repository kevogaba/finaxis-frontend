import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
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
import {
  DRAFT_ACCOUNT_CEILING,
  getChartIndex,
  journalAccountOptions,
  readFunctionalCurrency,
  resolveJournalAccounts,
  unindexedAccountIds,
} from '@/modules/accounting/journals/account-options';
import { JournalWizard } from '@/modules/accounting/journals/components/journal-wizard';
import { getManualJournal, isJournalNotFound } from '@/modules/accounting/journals/journal-service';
import { canWriteJournals, journalActionState } from '@/modules/accounting/journals/journal-rules';
import { formValuesFromJournal } from '@/modules/accounting/journals/journal-form-schema';

export const metadata: Metadata = { title: 'Edit journal' };

interface EditManualJournalPageProps {
  params: Promise<{ journalId: string }>;
}

/** Edit a draft as a page of its own (R12). Only the draft's maker may save it; the platform checks. */
export default async function EditManualJournalPage({ params }: EditManualJournalPageProps) {
  const { journalId } = await params;
  if (!UUID_PATTERN.test(journalId)) notFound();

  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const back = `/accounting/manual-journals/${journalId}`;
  const header = (
    <PageHeader
      eyebrow="Accounting · Manual journals"
      title="Edit journal"
      description="Change the draft's details and lines. Saving keeps the draft a draft."
    />
  );

  const write = canWriteJournals(holder);
  if (!write.visible) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }
  if (!write.allowed) {
    return (
      <>
        {header}
        <Paper sx={{ p: 6, display: 'grid', gap: 3 }}>
          <Typography>{write.reason}</Typography>
          <Typography>
            <NextLink href={back}>Back to the journal</NextLink>
          </Typography>
        </Paper>
      </>
    );
  }

  const read = await load(getManualJournal(journalId));
  if (!read.ok) {
    if (isJournalNotFound(read.problem.code)) notFound();
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={read.problem} />
        </Paper>
      </>
    );
  }
  const journal = read.value;

  // R17: the status gate names why a journal that is not a draft cannot be edited.
  const editable = journalActionState(holder, journal, 'edit', {
    selectedBranchId: resolved?.context.branch?.id ?? null,
    branchName: null,
    businessDate: null,
  });
  if (!editable.allowed) {
    return (
      <>
        {header}
        <Paper sx={{ p: 6, display: 'grid', gap: 3 }}>
          <Typography>{editable.reason}</Typography>
          <Typography>
            <NextLink href={back}>Back to the journal</NextLink>
          </Typography>
        </Paper>
      </>
    );
  }

  const index = await load(getChartIndex());
  if (!index.ok) {
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={index.problem} />
        </Paper>
      </>
    );
  }
  // R6: a line whose account the picker does not offer still shows, marked unavailable. Every
  // account the draft names is looked up (up to the line maximum), so an edit never shows a blank.
  const lineIds = journal.lines.map((line) => line.accountId);
  const [functionalCurrency, lineAccounts] = await Promise.all([
    readFunctionalCurrency(holder, index.value),
    resolveJournalAccounts(lineIds, index.value, DRAFT_ACCOUNT_CEILING),
  ]);
  // Said so when a line's account is still unknown (a failed read), as the chart's own truncation is.
  const notListed = unindexedAccountIds(lineIds, index.value).some((id) => !lineAccounts.has(id));

  return (
    <>
      {header}
      <Paper>
        <JournalWizard
          // A new row version remounts the wizard, so "Reload draft" shows the newer draft and a
          // second save cannot send the old values under the new version (R12).
          key={journal.rowVersion}
          mode="edit"
          journalId={journalId}
          rowVersion={journal.rowVersion}
          defaults={formValuesFromJournal(journal, functionalCurrency)}
          options={journalAccountOptions(index.value, [...lineAccounts.values()])}
          truncated={index.value.truncated || notListed}
          functionalCurrency={functionalCurrency}
          cancelHref={back}
          contextOrganisationId={resolved?.context.organization.id}
        />
      </Paper>
    </>
  );
}
