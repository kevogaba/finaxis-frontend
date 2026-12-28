import { notFound, redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { OpeningChecksCard } from '@/modules/accounting/opening-balances/components/opening-checks-card';
import { OpeningFacts } from '@/modules/accounting/opening-balances/components/opening-facts';
import { OpeningJournalsCard } from '@/modules/accounting/opening-balances/components/opening-journals-card';
import { OpeningLinesTable } from '@/modules/accounting/opening-balances/components/opening-lines-table';
import { OpeningTotals } from '@/modules/accounting/opening-balances/components/opening-totals';
import type { OpeningBatch } from '@/modules/accounting/opening-balances/opening-contract';
import { parseOpeningLinePaging } from '@/modules/accounting/opening-balances/opening-query';
import { isRejectedDraft } from '@/modules/accounting/opening-balances/opening-rules';
import {
  getOpeningBatch,
  getOpeningProblems,
  listOpeningLines,
} from '@/modules/accounting/opening-balances/opening-service';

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
    // The maker is told in the header that someone else decides.
    if (batch.createdBy === userId) return null;
    return (
      <Alert severity="info" role="note">
        These are waiting for approval. Check the lines and totals before you decide.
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

/** The Lines tab: what would refuse the next step, the batch's facts, totals, a page of its lines, and what it posted. */
export default async function OpeningBatchPage({ params, searchParams }: OpeningBatchPageProps) {
  const { batchId } = await params;
  if (!UUID_PATTERN.test(batchId)) notFound();
  const query = toSearchParams(await searchParams);

  const selected = await getCurrentContextProfile();
  // The layout has already gated the record for a resolved holder.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);

  const [read, lines] = await Promise.all([
    load(getOpeningBatch(batchId)),
    load(listOpeningLines(batchId, parseOpeningLinePaging(query))),
  ]);
  if (!read.ok) {
    return (
      <Paper>
        <ErrorState problem={read.problem} />
      </Paper>
    );
  }
  const batch = read.value;
  const path = `/accounting/opening-balances/${batch.id}`;
  const redirectPage = lines.ok ? lastPageIfPastEnd(lines.value.page) : null;
  if (redirectPage !== null) {
    redirect(hrefWith(path, query, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  const items = lines.ok ? lines.value.items : [];
  const { journals } = batch;
  const showJournals = journals.length > 0 && canTenantWide(holder, 'journal.view');
  const judged = batch.status === 'DRAFT' || batch.status === 'PENDING_APPROVAL';
  const [checks, people, timeZone, branchNames] = await Promise.all([
    judged ? load(getOpeningProblems(batch.id)) : null,
    resolveUserNames(
      [batch.createdBy, batch.submittedBy, batch.decidedBy, batch.reversedBy].filter(
        (id): id is string => id !== null,
      ),
    ),
    getOrganisationTimeZone(),
    resolveBranchNames(
      [...items, ...journals]
        .map((entry) => entry.branchId)
        .filter((id): id is string => id !== null),
      selected.profile,
    ),
  ]);

  const lineCount = batch.lineCount ?? 0;

  return (
    <PageStack>
      <StatusNote batch={batch} userId={selected.profile.user_id} />
      {checks !== null &&
        (checks.ok ? (
          <OpeningChecksCard status={batch.status} problems={checks.value} />
        ) : (
          <SectionCard title="Checks">
            <ErrorState problem={checks.problem} />
          </SectionCard>
        ))}
      <SectionCard title="Details">
        <OpeningFacts batch={batch} people={people} timeZone={timeZone} />
      </SectionCard>
      {showJournals && (
        <OpeningJournalsCard
          openingDate={batch.openingDate}
          journals={journals}
          reversed={batch.status === 'REVERSED'}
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
                  branchNames={branchNames}
                  functionalCurrency={batch.functionalCurrencyCode}
                />
                <TablePaginationBar page={lines.value.page} />
              </>
            )}
          </ListBusyRegion>
        </SectionCard>
      </ListNavigationProvider>
    </PageStack>
  );
}
