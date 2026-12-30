import { notFound, redirect } from 'next/navigation';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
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
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { DetailComparison } from '@/modules/accounting/opening-balances/components/detail-comparison';
import { compareDetail } from '@/modules/accounting/opening-balances/opening-detail';
import { parseOpeningLinePaging } from '@/modules/accounting/opening-balances/opening-query';
import { openingNextSteps } from '@/modules/accounting/opening-balances/opening-rules';
import { getOpeningBatch } from '@/modules/accounting/opening-balances/opening-service';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { OpeningSharesTable } from '@/modules/shares/openings/components/opening-shares-table';
import { openingSharesPath, SHARES_WORDS } from '@/modules/shares/openings/opening-shares-rules';
import {
  getOpeningShareTotals,
  listOpeningShares,
  readLedgerShareLines,
} from '@/modules/shares/openings/opening-shares-service';

const COMPARED =
  "Each branch's line on the share capital control account must equal what its members had paid.";
const NOT_COMPARED =
  "The batch's own share capital lines can't be shown beside these: that needs access to the chart of accounts and an account of the type Share capital.";

interface OpeningMemberSharesPageProps {
  params: Promise<{ batchId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The Members' shares tab: whether each branch agrees with the batch, then a page of the members. */
export default async function OpeningMemberSharesPage({
  params,
  searchParams,
}: OpeningMemberSharesPageProps) {
  const { batchId } = await params;
  if (!UUID_PATTERN.test(batchId)) notFound();
  const query = toSearchParams(await searchParams);

  const selected = await getCurrentContextProfile();
  // The layout has already gated the record for a resolved holder.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);

  const [read, lines, totals, ledgerRead] = await Promise.all([
    load(getOpeningBatch(batchId)),
    load(listOpeningShares(batchId, parseOpeningLinePaging(query))),
    load(getOpeningShareTotals(batchId)),
    load(readLedgerShareLines(batchId, holder)),
  ]);
  if (!read.ok) {
    return (
      <Paper>
        <ErrorState problem={read.problem} />
      </Paper>
    );
  }
  const batch = read.value;
  const path = openingSharesPath(batch.id);
  const redirectPage = lines.ok ? lastPageIfPastEnd(lines.value.page) : null;
  if (redirectPage !== null) {
    redirect(hrefWith(path, query, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  const items = lines.ok ? lines.value.items : [];
  const ledger = ledgerRead.ok ? ledgerRead.value : null;
  const comparison = totals.ok
    ? compareDetail(ledger ?? [], totals.value, batch.functionalCurrencyCode)
    : [];
  const [members, branchNames] = await Promise.all([
    readMembers(
      items.map((line) => line.memberId),
      holder,
    ),
    resolveBranchNames(
      [...items.map((line) => line.branchId), ...comparison.map((row) => row.branchId)].filter(
        (id): id is string => id !== null,
      ),
      selected.profile,
    ),
  ]);
  const branchLabel = (id: string | null) =>
    id === null ? 'Head office' : (branchNames.get(id) ?? `Branch ${shortId(id)}`);
  const editable = openingNextSteps(holder, batch, selected.profile.user_id).actions.includes(
    'editLines',
  );

  return (
    <PageStack>
      <SectionCard
        title="Share capital by branch"
        description={!ledgerRead.ok ? undefined : ledger === null ? NOT_COMPARED : COMPARED}
      >
        {!totals.ok ? (
          <ErrorState problem={totals.problem} />
        ) : !ledgerRead.ok ? (
          // Without the batch's own lines nobody can say that there are none, or that they agree.
          <ErrorState problem={ledgerRead.problem} />
        ) : comparison.length === 0 ? (
          ledger === null ? (
            <EmptyState
              title="No members' shares yet"
              description="Each branch shows here once its members' shares are added."
            />
          ) : (
            <EmptyState
              title="No share capital in this batch"
              description="Leave this empty if the society has no share capital to bring in."
            />
          )
        ) : (
          <DetailComparison
            words={SHARES_WORDS}
            rows={comparison}
            branchLabel={branchLabel}
            currencyCode={batch.functionalCurrencyCode}
            compared={ledger !== null}
          />
        )}
      </SectionCard>
      <ListNavigationProvider>
        <SectionCard
          title="Members' shares"
          description="What each member had paid for shares by the opening date."
          actions={
            editable && (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
                <Button component={NextLink} href={`${path}/import`} variant="outlined">
                  Load a file
                </Button>
                <Button component={NextLink} href={`${path}/new`} variant="outlined">
                  Add member
                </Button>
              </Box>
            )
          }
        >
          <ListNavigationProgress />
          <ListBusyRegion>
            {!lines.ok ? (
              <ErrorState problem={lines.problem} />
            ) : items.length === 0 ? (
              <EmptyState
                title="No members' shares yet"
                description="Load a file, or add members one at a time."
              />
            ) : (
              <>
                <OpeningSharesTable
                  batchId={batch.id}
                  lines={items}
                  members={members}
                  branchLabel={branchLabel}
                  editable={editable}
                  contextOrganisationId={selected.context.organization.id}
                />
                {members.size === 0 && (
                  <Typography variant="body2" sx={{ p: 4, color: 'text.secondary' }}>
                    Members&apos; names need access to the member register.
                  </Typography>
                )}
                <TablePaginationBar page={lines.value.page} />
              </>
            )}
          </ListBusyRegion>
        </SectionCard>
      </ListNavigationProvider>
    </PageStack>
  );
}
