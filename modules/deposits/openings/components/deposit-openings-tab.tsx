import type { ReactNode } from 'react';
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
import {
  DetailComparison,
  type ComparisonWords,
} from '@/modules/accounting/opening-balances/components/detail-comparison';
import {
  compareDetail,
  type DetailTotal,
  type LedgerDetailLine,
} from '@/modules/accounting/opening-balances/opening-detail';
import { readLedgerDetailLines } from '@/modules/accounting/opening-balances/opening-detail-service';
import { parseOpeningLinePaging } from '@/modules/accounting/opening-balances/opening-query';
import { openingNextSteps } from '@/modules/accounting/opening-balances/opening-rules';
import { getOpeningBatch } from '@/modules/accounting/opening-balances/opening-service';
import { readMembers } from '@/modules/members/data-requests/request-service';
import type { DepositFamily } from '../../families';
import { interestTotals, type DepositOpeningLine } from '../deposit-opening-contract';
import { INTEREST_WORDS, OPENING_WORDS, openingDepositsPath } from '../deposit-opening-rules';
import { getDepositOpeningTotals, listDepositOpenings } from '../deposit-opening-service';
import { DepositOpeningsTable } from './deposit-openings-table';

const lower = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);
const COMPARED = (words: ComparisonWords) =>
  `Each branch's line in the batch must equal its ${lower(words.members)}.`;
const NOT_COMPARED =
  "The batch's own lines can't be shown beside these: that needs access to the chart of accounts.";

interface DepositOpeningsTabProps {
  family: DepositFamily;
  params: Promise<{ batchId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** A family's tab of an opening batch: whether each branch agrees with the batch, then a page of the
 * accounts. Interest owed has a line of its own, so it is compared by itself. */
export async function DepositOpeningsTab({
  family,
  params,
  searchParams,
}: DepositOpeningsTabProps) {
  const { batchId } = await params;
  if (!UUID_PATTERN.test(batchId)) notFound();
  const query = toSearchParams(await searchParams);

  const selected = await getCurrentContextProfile();
  // The layout has already gated the record for a resolved holder.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const words = OPENING_WORDS[family];

  const [read, lines, totals, ledgerRead] = await Promise.all([
    load(getOpeningBatch(batchId)),
    load(listDepositOpenings(family, batchId, parseOpeningLinePaging(query))),
    load(getDepositOpeningTotals(family, batchId)),
    load(readLedgerDetailLines(batchId, holder, [words.kind, 'ACCRUED_INTEREST_PAYABLE'])),
  ]);
  if (!read.ok) {
    return (
      <Paper>
        <ErrorState problem={read.problem} />
      </Paper>
    );
  }
  const batch = read.value;
  const path = openingDepositsPath(family, batch.id);
  const redirectPage = lines.ok ? lastPageIfPastEnd(lines.value.page) : null;
  if (redirectPage !== null) {
    redirect(hrefWith(path, query, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  const items: readonly DepositOpeningLine[] = lines.ok ? lines.value.items : [];
  const ledger = ledgerRead.ok ? ledgerRead.value : null;
  const stated = totals.ok ? totals.value : [];
  const compare = (own: readonly LedgerDetailLine[] | undefined, detail: readonly DetailTotal[]) =>
    compareDetail(own ?? [], detail, batch.functionalCurrencyCode);
  const balances = compare(ledger?.get(words.kind), stated);
  const interest =
    family === 'savings'
      ? compare(ledger?.get('ACCRUED_INTEREST_PAYABLE'), interestTotals(stated))
      : [];
  const [members, branchNames] = await Promise.all([
    readMembers(
      items.map((line) => line.memberId),
      holder,
    ),
    resolveBranchNames(
      [...items, ...balances, ...interest].flatMap(({ branchId }) => branchId ?? []),
      selected.profile,
    ),
  ]);
  const branchLabel = (id: string | null) =>
    id === null ? 'Head office' : (branchNames.get(id) ?? `Branch ${shortId(id)}`);
  const editable = openingNextSteps(holder, batch, selected.profile.user_id).actions.includes(
    'editLines',
  );

  const comparison = (of: ComparisonWords, rows: typeof balances, empty: ReactNode) => (
    <SectionCard
      title={of.title}
      description={!ledgerRead.ok ? undefined : ledger === null ? NOT_COMPARED : COMPARED(of)}
    >
      {!totals.ok ? (
        <ErrorState problem={totals.problem} />
      ) : !ledgerRead.ok ? (
        // Without the batch's own lines nobody can say that there are none, or that they agree.
        <ErrorState problem={ledgerRead.problem} />
      ) : rows.length === 0 ? (
        empty
      ) : (
        <DetailComparison
          words={of}
          rows={rows}
          branchLabel={branchLabel}
          currencyCode={batch.functionalCurrencyCode}
          compared={ledger !== null}
        />
      )}
    </SectionCard>
  );

  return (
    <PageStack>
      {comparison(
        words.comparison,
        balances,
        ledger === null ? (
          <EmptyState
            title={`No ${lower(words.title)} yet`}
            description="Each branch shows here once its accounts are added."
          />
        ) : (
          <EmptyState title={words.nothing.title} description={words.nothing.description} />
        ),
      )}
      {interest.length > 0 && comparison(INTEREST_WORDS, interest, null)}
      <ListNavigationProvider>
        <SectionCard
          title={words.title}
          description={words.description}
          actions={
            editable && (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
                <Button component={NextLink} href={`${path}/import`} variant="outlined">
                  Load a file
                </Button>
                <Button component={NextLink} href={`${path}/new`} variant="outlined">
                  {words.add}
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
                title={`No ${lower(words.title)} yet`}
                description={editable ? words.empty : 'None were added to this batch.'}
              />
            ) : (
              <>
                <DepositOpeningsTable
                  family={family}
                  batchId={batch.id}
                  lines={items}
                  members={members}
                  branchLabel={branchLabel}
                  editable={editable}
                  editHref={({ productId, oldAccountNumber }) =>
                    oldAccountNumber === null
                      ? null
                      : hrefWith(`${path}/edit`, new URLSearchParams(), {
                          product: productId,
                          account: oldAccountNumber,
                          page: String(lines.value.page.number),
                          size: String(lines.value.page.size),
                        })
                  }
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
