import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { RecordHero } from '@/components/data-display/record-hero';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, shortId } from '@/lib/format';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { JournalActions } from '@/modules/accounting/journals/components/journal-actions';
import { JournalStatusChip } from '@/modules/accounting/journals/components/journal-status-chip';
import {
  canReadManualJournals,
  journalNextSteps,
} from '@/modules/accounting/journals/journal-rules';
import {
  getManualJournal,
  isJournalNotFound,
  resolveBranchNames,
} from '@/modules/accounting/journals/journal-service';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';

export const metadata: Metadata = { title: 'Manual journal' };

const EYEBROW = `${accountingWorkspace.name} · Manual journal`;
const FORBIDDEN_DESCRIPTION =
  'Manual journals need access across the organisation. Your access is limited to some branches.';

interface ManualJournalRecordLayoutProps {
  children: ReactNode;
  params: Promise<{ journalId: string }>;
}

/**
 * The journal record shell (`/accounting/manual-journals/[journalId]`): a hero with the status and
 * the actions the holder may take now, then the tabs. A next step that waits on something else (a
 * missing rate, another branch) is the hero's note.
 */
export default async function ManualJournalRecordLayout({
  children,
  params,
}: ManualJournalRecordLayoutProps) {
  const { journalId } = await params;
  if (!UUID_PATTERN.test(journalId)) notFound();

  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);

  if (!resolved || !canReadManualJournals(holder)) {
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Manual journal" />
        <Paper>
          <ForbiddenState description={FORBIDDEN_DESCRIPTION} />
        </Paper>
      </>
    );
  }

  const [journal, business] = await Promise.all([
    load(getManualJournal(journalId)),
    load(getBusinessDate()),
  ]);
  if (!journal.ok) {
    if (isJournalNotFound(journal.problem.code)) notFound();
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Manual journal" />
        <Paper>
          <ErrorState problem={journal.problem} />
        </Paper>
      </>
    );
  }

  const record = journal.value;
  const branchNames = await resolveBranchNames(
    record.branchId === null ? [] : [record.branchId],
    resolved.profile,
  );
  const branchName = record.branchId === null ? null : (branchNames.get(record.branchId) ?? null);
  const branchLabel =
    record.branchId === null
      ? 'All branches'
      : (branchName ?? `Branch ${shortId(record.branchId)}`);
  // The sentence names the branch as the header does: its name, else "Branch <shortId>" (R4).
  const next = journalNextSteps(holder, record, {
    selectedBranchId: resolved.context.branch?.id ?? null,
    branchName: record.branchId === null ? null : branchLabel,
    businessDate: business.ok ? business.value.date : null,
    callerId: resolved.profile.user_id,
  });

  const base = `/accounting/manual-journals/${record.id}`;
  const postingDate = record.postingDate
    ? formatBusinessDate(record.postingDate, 'short')
    : 'not set';

  return (
    <>
      <RecordHero
        back={{ href: '/accounting/manual-journals', label: 'Back to manual journals' }}
        avatar={{ kind: 'icon', icon: <ReceiptLongOutlined /> }}
        eyebrow={EYEBROW}
        title={record.title}
        subtitle={`Posting date ${postingDate} · ${branchLabel}`}
        status={<JournalStatusChip status={record.status} />}
        actions={
          <JournalActions
            journalId={record.id}
            title={record.title}
            actions={next.actions}
            editHref={`${base}/edit`}
            contextOrganisationId={resolved.context.organization.id}
          />
        }
        note={next.note}
      />
      <RecordTabs
        label="Journal sections"
        tabs={[
          { href: base, label: 'Details' },
          { href: `${base}/revisions`, label: 'Revisions' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
