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
import {
  FEES_WORDS,
  INTEREST_WORDS,
  openingLoansPath,
  partTotals,
  PRINCIPAL_WORDS,
} from '../loan-opening-rules';
import { getLoanOpeningTotals, listLoanOpenings } from '../loan-opening-service';
import { LoanOpeningsTable } from './loan-openings-table';

const lower = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);
const COMPARED = (words: ComparisonWords) =>
  `Each branch's line in the batch must equal its ${lower(words.members)}.`;
const FEES_NOTE =
  "The batch's lines on the accounts for charges and penalties must add up to the same in each branch. That is checked when the batch is approved.";
const NOT_COMPARED =
  "The batch's own lines can't be shown beside these: that needs access to the chart of accounts.";

interface LoanOpeningsTabProps {
  params: Promise<{ batchId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The Loans tab of an opening batch: whether each branch agrees with the batch, then a page of the
 * loans. Interest owed has a line of its own, so it is compared by itself; charges and penalties go to
 * the accounts of each product, which only the platform can add up. */
export async function LoanOpeningsTab({ params, searchParams }: LoanOpeningsTabProps) {
  const { batchId } = await params;
  if (!UUID_PATTERN.test(batchId)) notFound();
  const query = toSearchParams(await searchParams);

  const selected = await getCurrentContextProfile();
  // The layout has already gated the record for a resolved holder.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);

  const [read, lines, totals, ledgerRead] = await Promise.all([
    load(getOpeningBatch(batchId)),
    load(listLoanOpenings(batchId, parseOpeningLinePaging(query))),
    load(getLoanOpeningTotals(batchId)),
    load(readLedgerDetailLines(batchId, holder, ['LOAN_PRINCIPAL', 'ACCRUED_INTEREST_RECEIVABLE'])),
  ]);
  if (!read.ok) {
    return (
      <Paper>
        <ErrorState problem={read.problem} />
      </Paper>
    );
  }
  const batch = read.value;
  const path = openingLoansPath(batch.id);
  const redirectPage = lines.ok ? lastPageIfPastEnd(lines.value.page) : null;
  if (redirectPage !== null) {
    redirect(hrefWith(path, query, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  const items = lines.ok ? lines.value.items : [];
  const ledger = ledgerRead.ok ? ledgerRead.value : null;
  const stated = totals.ok ? totals.value : [];
  const compare = (own: readonly LedgerDetailLine[] | undefined, detail: readonly DetailTotal[]) =>
    compareDetail(own ?? [], detail, batch.functionalCurrencyCode, 'DEBIT');
  const principal = compare(ledger?.get('LOAN_PRINCIPAL'), partTotals(stated, 'principal'));
  const interest = compare(
    ledger?.get('ACCRUED_INTEREST_RECEIVABLE'),
    partTotals(stated, 'accruedInterest'),
  );
  const fees = compare([], partTotals(stated, 'feesAndPenalties'));
  const [members, branchNames] = await Promise.all([
    readMembers(
      items.map((line) => line.memberId),
      holder,
    ),
    resolveBranchNames(
      [...items, ...principal, ...interest, ...fees].flatMap(({ branchId }) => branchId ?? []),
      selected.profile,
    ),
  ]);
  const branchLabel = (id: string | null) =>
    id === null ? 'Head office' : (branchNames.get(id) ?? `Branch ${shortId(id)}`);
  const editable = openingNextSteps(holder, batch, selected.profile.user_id).actions.includes(
    'editLines',
  );

  const comparison = (of: ComparisonWords, rows: typeof principal, empty: ReactNode) => (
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
        PRINCIPAL_WORDS,
        principal,
        ledger === null ? (
          <EmptyState
            title="No loans yet"
            description="Each branch shows here once its loans are added."
          />
        ) : (
          <EmptyState
            title="No loans in this batch"
            description="Leave this empty if the society has no running loans to bring in."
          />
        ),
      )}
      {interest.length > 0 && comparison(INTEREST_WORDS, interest, null)}
      {fees.length > 0 && (
        <SectionCard title={FEES_WORDS.title} description={FEES_NOTE}>
          <DetailComparison
            words={FEES_WORDS}
            rows={fees}
            branchLabel={branchLabel}
            currencyCode={batch.functionalCurrencyCode}
            compared={false}
          />
        </SectionCard>
      )}
      <ListNavigationProvider>
        <SectionCard
          title="Loans"
          description="Each loan that was still owed on the opening date. Add members' deposits first if some of them are kept back for a loan."
          actions={
            editable && (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
                <Button component={NextLink} href={`${path}/import`} variant="outlined">
                  Load a file
                </Button>
                <Button component={NextLink} href={`${path}/new`} variant="outlined">
                  Add loan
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
                title="No loans yet"
                description={
                  editable
                    ? 'Load a file, or add loans one at a time.'
                    : 'None were added to this batch.'
                }
              />
            ) : (
              <>
                <LoanOpeningsTable
                  batchId={batch.id}
                  lines={items}
                  members={members}
                  branchLabel={branchLabel}
                  editable={editable}
                  editHref={({ oldLoanNumber }) =>
                    hrefWith(`${path}/edit`, new URLSearchParams(), {
                      loan: oldLoanNumber,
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
