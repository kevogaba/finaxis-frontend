import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import type { BackendProfile } from '@/auth/context.types';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CursorPaginationBar } from '@/components/data-display/cursor-pagination-bar';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { toSearchParams } from '@/lib/api/query-string';
import { shortId } from '@/lib/format';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import {
  accountingApprovalsAccess,
  approvalBranchHint,
  hasAccountingApprovals,
} from '@/modules/accounting/approvals/approvals-rules';
import { DecidedElsewhereCard } from '@/modules/accounting/approvals/components/decided-elsewhere-card';
import { pendingAdoptionSection } from '@/modules/accounting/chart-templates/components/pending-adoption-section';
import { pendingRatesSection } from '@/modules/accounting/exchange-rates/components/pending-rates-section';
import { pendingTolerancesSection } from '@/modules/accounting/exchange-rates/components/pending-tolerances-section';
import { ManualJournalsTable } from '@/modules/accounting/journals/components/manual-journals-table';
import {
  DEFAULT_JOURNAL_PAGE_SIZE,
  parseApprovalsQuery,
  type ApprovalsQuery,
} from '@/modules/accounting/journals/journal-query';
import {
  listManualJournals,
  resolveBranchNames,
} from '@/modules/accounting/journals/journal-service';
import { listAppropriations } from '@/modules/accounting/appropriations/appropriation-service';
import { AppropriationsTable } from '@/modules/accounting/appropriations/components/appropriations-table';
import { OpeningBatchesTable } from '@/modules/accounting/opening-balances/components/opening-batches-table';
import { listOpeningBatches } from '@/modules/accounting/opening-balances/opening-service';

export const metadata: Metadata = { title: 'Approvals' };

const NOTE_INVALID_CURSOR = 'That page link is no longer valid, so the first page is shown.';
const OPENING_TITLE = 'Opening balances waiting for approval';
const APPROPRIATIONS_TITLE = 'Surplus appropriations waiting for approval';
const JOURNALS_TITLE = 'Manual journals waiting for approval';

interface ApprovalsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * The accounting approvals area (`/accounting/approvals`): the chart template, opening balances,
 * surplus appropriations and manual journals waiting for a decision, the journals one cursor page at a
 * time, the newest pending appropriations, exchange rates and tolerances, and a pointer to where chart accounts and period closes are decided. The layout has
 * already gated the workspace.
 */
export default async function AccountingApprovalsPage({ searchParams }: ApprovalsPageProps) {
  const requested = parseApprovalsQuery(toSearchParams(await searchParams));
  const [selected, timeZone] = await Promise.all([
    getCurrentContextProfile(),
    getOrganisationTimeZone(),
  ]);
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const access = accountingApprovalsAccess(permissionHolder(profile));

  const header = (
    <PageHeader
      eyebrow={accountingWorkspace.name}
      title="Approvals"
      description="What is waiting for a second person's decision."
    />
  );

  if (profile === undefined || !hasAccountingApprovals(access)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  return (
    <>
      {header}
      <PageStack>
        {access.chartTemplates
          ? await pendingAdoptionSection({ callerId: profile.user_id, timeZone })
          : null}
        {access.openingBalances ? await openingBalancesSection() : null}
        {access.appropriations ? await appropriationsSection() : null}
        {access.journals ? await journalsSection({ requested, timeZone, profile }) : null}
        {access.rates ? await pendingRatesSection({ callerId: profile.user_id, timeZone }) : null}
        {access.tolerances
          ? await pendingTolerancesSection({ callerId: profile.user_id, timeZone })
          : null}
        <DecidedElsewhereCard accounts={access.accounts} periods={access.periods} />
      </PageStack>
    </>
  );
}

/**
 * The opening balances waiting for approval. An organisation has at most one open batch, so one row
 * is all there can be.
 */
async function openingBalancesSection() {
  const result = await load(listOpeningBatches({ page: 0, size: 10, status: 'PENDING_APPROVAL' }));
  const framed = (content: ReactNode) => <SectionCard title={OPENING_TITLE}>{content}</SectionCard>;
  if (!result.ok) return framed(<ErrorState problem={result.problem} />);
  const batches = result.value.items;
  if (batches.length === 0) {
    return framed(
      <Box sx={{ px: 4, py: 4, textAlign: 'center' }}>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          No opening balances are waiting.
        </Typography>
      </Box>,
    );
  }
  const people = await resolveUserNames(batches.map((batch) => batch.createdBy));
  return framed(<OpeningBatchesTable batches={batches} people={people} caption={OPENING_TITLE} />);
}

/** The newest appropriations waiting for approval; the list page holds the rest. */
async function appropriationsSection() {
  const status = 'PENDING_APPROVAL';
  const result = await load(listAppropriations({ page: 0, size: 10, status }));
  const framed = (content: ReactNode) => (
    <SectionCard title={APPROPRIATIONS_TITLE}>{content}</SectionCard>
  );
  if (!result.ok) return framed(<ErrorState problem={result.problem} />);
  const { items, page } = result.value;
  if (items.length === 0) {
    return framed(
      <Box sx={{ px: 4, py: 4, textAlign: 'center' }}>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          No surplus appropriations are waiting.
        </Typography>
      </Box>,
    );
  }
  const people = await resolveUserNames(items.map((item) => item.createdBy));
  return framed(
    <>
      <AppropriationsTable appropriations={items} people={people} caption={APPROPRIATIONS_TITLE} />
      {page.totalItems > items.length && (
        <Typography variant="body2" sx={{ p: 4 }}>
          <Link component={NextLink} href={`/accounting/appropriations?status=${status}`}>
            {`See all ${String(page.totalItems)} waiting`}
          </Link>
        </Typography>
      )}
    </>,
  );
}

interface JournalsSectionInput {
  requested: ApprovalsQuery;
  timeZone: string;
  profile: BackendProfile;
}

/** The manual journals waiting for approval (R13), each row with its branch hint (R4). */
async function journalsSection({ requested, timeZone, profile }: JournalsSectionInput) {
  // A malformed trail is dropped whole, so the first page is read with the same size.
  let query: ApprovalsQuery = requested.malformed
    ? { ...requested, cursor: null, trail: [] }
    : requested;
  let note = requested.malformed;
  const read = (current: ApprovalsQuery) =>
    load(
      listManualJournals({
        cursor: current.cursor,
        size: current.size,
        status: 'PENDING_APPROVAL',
        from: null,
        to: null,
      }),
    );
  let result = await read(query);
  // The backend refuses a cursor it cannot read (400 invalid_parameter): show the first page.
  if (!result.ok && query.cursor !== null && result.problem.code === 'invalid_parameter') {
    note = true;
    query = { ...query, cursor: null, trail: [] };
    result = await read(query);
  }

  if (!result.ok) {
    return (
      <SectionCard title={JOURNALS_TITLE}>
        <ErrorState problem={result.problem} />
      </SectionCard>
    );
  }

  const { items: journals, nextCursor } = result.value;
  const onFirstPage = query.cursor === null;
  const endOfList = journals.length === 0 && !onFirstPage;
  const nothingWaiting = journals.length === 0 && onFirstPage;

  // Branch names come from the profile first, then the branch index (R4); the selected branch is
  // the session's, and a journal on another branch cannot be approved from here.
  const selectedBranchId = profile.selected_branch?.id ?? null;
  const branchNames = await resolveBranchNames(
    journals.flatMap((journal) => (journal.branchId === null ? [] : [journal.branchId])),
    profile,
  );
  const branchLabel = (id: string) => branchNames.get(id) ?? `Branch ${shortId(id)}`;
  const hints = new Map<string, string>();
  journals.forEach((journal) => {
    if (journal.branchId === null) return;
    const hint = approvalBranchHint(
      journal.branchId,
      selectedBranchId,
      branchLabel(journal.branchId),
    );
    if (hint !== undefined) hints.set(journal.id, hint);
  });

  return (
    <SectionCard title={JOURNALS_TITLE}>
      <ListNavigationProvider>
        <ListToolbar
          timeZone={timeZone}
          fields={[]}
          resultLabel={`${journals.length} on this page`}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {note && (
            <Box sx={{ px: 4, pt: 3 }}>
              <Alert severity="info" role="note">
                {NOTE_INVALID_CURSOR}
              </Alert>
            </Box>
          )}
          {journals.length > 0 && (
            <ManualJournalsTable
              journals={journals}
              branchNames={branchNames}
              hints={hints}
              caption={JOURNALS_TITLE}
            />
          )}
          {endOfList && (
            <Box sx={{ px: 4, py: 4, textAlign: 'center' }}>
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                No more journals.
              </Typography>
            </Box>
          )}
          {nothingWaiting && (
            <Box sx={{ px: 4, py: 4, textAlign: 'center' }}>
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                Nothing is waiting for approval.
              </Typography>
            </Box>
          )}
          {!nothingWaiting && (
            <CursorPaginationBar
              nextCursor={nextCursor}
              shown={journals.length}
              defaultSize={DEFAULT_JOURNAL_PAGE_SIZE}
              restart={note}
            />
          )}
        </ListBusyRegion>
      </ListNavigationProvider>
    </SectionCard>
  );
}
