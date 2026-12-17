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
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, shortId } from '@/lib/format';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import {
  JournalActions,
  type JournalActionView,
} from '@/modules/accounting/journals/components/journal-actions';
import { JournalStatusChip } from '@/modules/accounting/journals/components/journal-status-chip';
import type { JournalContext, JournalAction } from '@/modules/accounting/journals/journal-rules';
import {
  canReadManualJournals,
  canWriteJournals,
  journalActionPermitted,
  journalActionState,
  journalCancelAction,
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
/** The transitions, in the order the action bar shows them. */
const TRANSITIONS: readonly Exclude<JournalAction, 'edit'>[] = [
  'submit',
  'approve',
  'reject',
  'cancel',
  'cancelStranded',
];

interface ManualJournalRecordLayoutProps {
  children: ReactNode;
  params: Promise<{ journalId: string }>;
}

/**
 * The journal record shell (`/accounting/manual-journals/[journalId]`): a hero with the status and
 * the action bar, then the tabs. Each action the holder may take is computed here, so the client
 * component receives only its state. Approve on another branch's journal is blocked with R4's
 * sentence and a way to change branch.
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
  const selectedBranchId = resolved.context.branch?.id ?? null;
  // The sentence names the branch as the header does: its name, else "Branch <shortId>" (R4).
  const context: JournalContext = {
    selectedBranchId,
    branchName: record.branchId === null ? null : branchLabel,
    businessDate: business.ok ? business.value.date : null,
  };
  const branchMismatch = record.branchId !== null && record.branchId !== selectedBranchId;

  // Only the cancel that applies to this holder is offered (S4-5): Cancel or Cancel stranded.
  const cancel = journalCancelAction(holder);
  const actions: JournalActionView[] = TRANSITIONS.filter(
    (action) =>
      (action !== 'cancel' && action !== 'cancelStranded' ? true : action === cancel) &&
      journalActionPermitted(holder, action),
  ).map((action) => {
    const state = journalActionState(holder, record, action, context);
    const changeBranch =
      !state.allowed &&
      action === 'approve' &&
      record.status === 'PENDING_APPROVAL' &&
      branchMismatch;
    return {
      action,
      allowed: state.allowed,
      ...(state.reason === undefined ? {} : { reason: state.reason }),
      ...(changeBranch ? { changeBranch: true } : {}),
    };
  });

  const write = canWriteJournals(holder);
  const editState = journalActionState(holder, record, 'edit', context);
  const edit = write.visible
    ? {
        allowed: write.allowed && editState.allowed,
        ...(write.allowed
          ? editState.reason === undefined
            ? {}
            : { reason: editState.reason }
          : { reason: write.reason }),
      }
    : null;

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
          actions.length > 0 || edit !== null ? (
            <JournalActions
              journalId={record.id}
              title={record.title}
              actions={actions}
              editHref={`${base}/edit`}
              edit={edit}
              contextOrganisationId={resolved.context.organization.id}
            />
          ) : undefined
        }
      />
      <RecordTabs
        label="Journal sections"
        tabs={[
          { href: base, label: 'Details' },
          { href: `${base}/revisions`, label: 'Revisions' },
        ]}
      />
      {children}
    </>
  );
}
