import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound, redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import FlagOutlined from '@mui/icons-material/FlagOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate } from '@/lib/format';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { journalLineAccountNames } from '@/modules/accounting/journals/account-options';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { OpeningActionBar } from '@/modules/accounting/opening-balances/components/opening-action-bar';
import { OpeningFacts } from '@/modules/accounting/opening-balances/components/opening-facts';
import { OpeningJournalsCard } from '@/modules/accounting/opening-balances/components/opening-journals-card';
import { OpeningLinesTable } from '@/modules/accounting/opening-balances/components/opening-lines-table';
import { OpeningStatusChip } from '@/modules/accounting/opening-balances/components/opening-status-chip';
import { OpeningTotals } from '@/modules/accounting/opening-balances/components/opening-totals';
import type { OpeningBatch } from '@/modules/accounting/opening-balances/opening-contract';
import { findOpeningJournals } from '@/modules/accounting/opening-balances/opening-journals';
import { parseOpeningLinePaging } from '@/modules/accounting/opening-balances/opening-query';
import {
  canReadOpeningBalances,
  isRejectedDraft,
  openingActions,
} from '@/modules/accounting/opening-balances/opening-rules';
import {
  getOpeningBatch,
  isOpeningBatchNotFound,
  listOpeningLines,
} from '@/modules/accounting/opening-balances/opening-service';

export const metadata: Metadata = { title: 'Opening balances' };

const EYEBROW = `${accountingWorkspace.name} · Opening balances`;
const NOTE_NO_CHART = 'Account names need access to the chart of accounts.';

/** What a reader must know before anything else: why it came back, or what it is waiting for. */
function StatusNote({ batch, userId }: { batch: OpeningBatch; userId: string }) {
  if (isRejectedDraft(batch)) {
    return (
      <Alert severity="warning" role="note">
        <AlertTitle>Rejected: changes needed</AlertTitle>
        {batch.statusReason ?? 'No reason was given.'}
      </Alert>
    );
  }
  if (batch.status === 'PENDING_APPROVAL') {
    return (
      <Alert severity="info" role="note">
        {batch.createdBy === userId
          ? "Someone else must approve these. You can't change or withdraw them while they wait. If something is wrong, ask an approver to reject them."
          : 'These are waiting for approval. Check the lines and totals before you decide.'}
      </Alert>
    );
  }
  if (batch.statusReason === null) return null;
  return (
    <Alert severity="info" role="note">
      {batch.status === 'CANCELLED'
        ? `Cancelled with this reason: ${batch.statusReason}`
        : `Approval note: ${batch.statusReason}`}
    </Alert>
  );
}

interface OpeningBatchPageProps {
  params: Promise<{ batchId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One batch: its status and actions, facts, totals, a page of its lines, and what it posted. */
export default async function OpeningBatchPage({ params, searchParams }: OpeningBatchPageProps) {
  const { batchId } = await params;
  if (!UUID_PATTERN.test(batchId)) notFound();
  const query = toSearchParams(await searchParams);

  const plain = (content: ReactNode) => (
    <>
      <PageHeader eyebrow={EYEBROW} title="Opening balances" />
      <Paper>{content}</Paper>
    </>
  );
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  if (!resolved || !canReadOpeningBalances(holder)) {
    return plain(
      <ForbiddenState description="Opening balances need access across the organisation." />,
    );
  }

  const [read, lines] = await Promise.all([
    load(getOpeningBatch(batchId)),
    load(listOpeningLines(batchId, parseOpeningLinePaging(query))),
  ]);
  if (!read.ok) {
    if (isOpeningBatchNotFound(read.problem.code)) notFound();
    return plain(<ErrorState problem={read.problem} />);
  }
  const batch = read.value;
  const path = `/accounting/opening-balances/${batch.id}`;
  const redirectPage = lines.ok ? lastPageIfPastEnd(lines.value.page) : null;
  if (redirectPage !== null) {
    redirect(hrefWith(path, query, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  const items = lines.ok ? lines.value.items : [];
  const hasJournals =
    batch.postingRequestId !== null &&
    (batch.status === 'POSTED' || batch.status === 'REVERSED') &&
    canTenantWide(holder, 'journal.view');
  const [{ accounts }, people, timeZone, journalsRead] = await Promise.all([
    journalLineAccountNames(
      holder,
      items.map((line) => line.accountId),
    ),
    resolveUserNames(
      [batch.createdBy, batch.submittedBy, batch.decidedBy, batch.reversedBy].filter(
        (id): id is string => id !== null,
      ),
    ),
    getOrganisationTimeZone(),
    hasJournals ? load(findOpeningJournals(batch)) : null,
  ]);
  const journals = journalsRead?.ok ? journalsRead.value : null;
  const branchNames = await resolveBranchNames(
    [
      ...items.map((line) => line.branchId),
      ...(journals?.posted ?? []).map((journal) => journal.branchId),
    ].filter((id): id is string => id !== null),
    resolved.profile,
  );

  const userId = resolved.profile.user_id;
  const actions = openingActions(holder, batch, userId);
  const lineCount = batch.lineCount ?? 0;

  return (
    <>
      <RecordHero
        back={{ href: '/accounting/opening-balances', label: 'Back to opening balances' }}
        avatar={{ kind: 'icon', icon: <FlagOutlined /> }}
        eyebrow={EYEBROW}
        title={`Opening balances as of ${formatBusinessDate(batch.openingDate, 'short')}`}
        subtitle={batch.description ?? undefined}
        status={<OpeningStatusChip status={batch.status} />}
        actions={
          actions.length > 0 ? (
            <OpeningActionBar
              batchId={batch.id}
              rowVersion={batch.rowVersion}
              actions={actions}
              details={{
                openingDate: fromWireDate(batch.openingDate),
                description: batch.description ?? '',
              }}
              contextOrganisationId={resolved.context.organization.id}
            />
          ) : undefined
        }
      />
      <Box sx={{ display: 'grid', gap: 3, mt: 3 }}>
        <StatusNote batch={batch} userId={userId} />
        <SectionCard title="Details">
          <OpeningFacts batch={batch} people={people} timeZone={timeZone} />
        </SectionCard>
        {hasJournals && (
          <OpeningJournalsCard
            openingDate={batch.openingDate}
            journals={journals}
            branchNames={branchNames}
          />
        )}
        <ListNavigationProvider>
          <SectionCard
            title="Lines"
            description={`Totals are in ${batch.functionalCurrencyCode}, the functional currency.`}
          >
            <Box sx={{ p: 4 }}>
              <OpeningTotals
                debit={batch.totalDebit ?? '0'}
                credit={batch.totalCredit ?? '0'}
                currency={batch.functionalCurrencyCode}
                lineCount={lineCount}
              />
            </Box>
            <ListNavigationProgress />
            <ListBusyRegion>
              {!lines.ok ? (
                <ErrorState problem={lines.problem} />
              ) : items.length === 0 ? (
                <EmptyState
                  title="No lines yet"
                  description="Add a line for each account that has a balance."
                />
              ) : (
                <>
                  <OpeningLinesTable
                    lines={items}
                    accounts={accounts}
                    branchNames={branchNames}
                    functionalCurrency={batch.functionalCurrencyCode}
                  />
                  {!canTenantWide(holder, 'gl_account.view') && (
                    <Typography variant="body2" sx={{ p: 4, color: 'text.secondary' }}>
                      {NOTE_NO_CHART}
                    </Typography>
                  )}
                  <TablePaginationBar page={lines.value.page} />
                </>
              )}
            </ListBusyRegion>
          </SectionCard>
        </ListNavigationProvider>
      </Box>
    </>
  );
}
