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
  draftLineAccounts,
  getChartIndex,
  journalAccountOptions,
  readFunctionalCurrency,
  resolveJournalAccounts,
} from '@/modules/accounting/journals/account-options';
import { JournalWizard } from '@/modules/accounting/journals/components/journal-wizard';
import { getManualJournal, isJournalNotFound } from '@/modules/accounting/journals/journal-service';
import { isActor } from '@/modules/accounting/people';
import {
  NOT_THE_MAKER,
  WRITE_NEEDS_CHART,
  canWriteJournals,
  journalActionPermitted,
  notEditableReason,
} from '@/modules/accounting/journals/journal-rules';
import { formValuesFromJournal } from '@/modules/accounting/journals/journal-form-schema';

export const metadata: Metadata = { title: 'Edit journal' };

interface EditManualJournalPageProps {
  params: Promise<{ journalId: string }>;
}

/** Edit a draft as a page of its own (R12). Only the draft's maker may. */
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

  if (!journalActionPermitted(holder, 'edit')) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }
  if (!canWriteJournals(holder)) {
    return (
      <>
        {header}
        <Paper sx={{ p: 6, display: 'grid', gap: 3 }}>
          <Typography>{WRITE_NEEDS_CHART}</Typography>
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

  // R17: why a journal that is not a draft, or is someone else's, cannot be edited.
  const notEditable =
    notEditableReason(journal.status) ??
    (isActor(resolved?.profile.user_id ?? '', journal.createdBy) ? null : NOT_THE_MAKER);
  if (notEditable !== null) {
    return (
      <>
        {header}
        <Paper sx={{ p: 6, display: 'grid', gap: 3 }}>
          <Typography>{notEditable}</Typography>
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
  // account the draft names is looked up (up to the line maximum); one that can't be read is named
  // from its line, so an edit never shows a blank.
  const lineIds = journal.lines.map((line) => line.accountId);
  const [functionalCurrency, lineAccounts] = await Promise.all([
    readFunctionalCurrency(holder, index.value),
    resolveJournalAccounts(lineIds, index.value, DRAFT_ACCOUNT_CEILING),
  ]);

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
          options={journalAccountOptions(
            index.value,
            draftLineAccounts(journal.lines, lineAccounts),
          )}
          truncated={index.value.truncated}
          functionalCurrency={functionalCurrency}
          cancelHref={back}
          contextOrganisationId={resolved?.context.organization.id}
        />
      </Paper>
    </>
  );
}
