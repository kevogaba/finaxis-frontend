import { load } from '@/lib/api/load';
import { parsePaging } from '@/lib/api/paging';
import { toSearchParams } from '@/lib/api/query-string';
import { LoanPayoutTable } from '@/modules/lending/loans/components/loan-record-tables';
import { LoanTabList } from '@/modules/lending/loans/components/loan-tab-list';
import { readLoanForTab } from '@/modules/lending/loans/loan-page';
import { LOAN_PAGE_SIZE } from '@/modules/lending/loans/loan-query';
import { loanPayoutsPath } from '@/modules/lending/loans/loan-rules';
import { listLoanPayouts } from '@/modules/lending/loans/loan-service';
import { viewsPayouts } from '@/modules/payments/payments-permissions';
import { payoutPath } from '@/modules/payments/payouts/payout-rules';

interface LoanPayoutsPageProps {
  params: Promise<{ loanId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** How the loan was paid out, and where the money went. */
export default async function LoanPayoutsPage({ params, searchParams }: LoanPayoutsPageProps) {
  const { loanId } = await params;
  const query = toSearchParams(await searchParams);
  const page = await readLoanForTab(loanId);
  if (page === null) return null; // the layout says why
  return (
    <LoanTabList
      title="Payouts"
      description="What was paid out, what was kept back for charges or an earlier loan, and where the rest went."
      path={loanPayoutsPath(loanId)}
      query={query}
      read={await load(listLoanPayouts(loanId, parsePaging(query, LOAN_PAGE_SIZE)))}
      empty={{
        title: 'No payouts',
        description: 'A loan brought in with the opening balances was paid out before.',
      }}
    >
      {(payouts) => (
        <LoanPayoutTable
          payouts={payouts}
          currencyCode={page.loan.currencyCode}
          payoutHref={viewsPayouts(page.holder) ? payoutPath : null}
        />
      )}
    </LoanTabList>
  );
}
