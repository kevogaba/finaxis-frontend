import { load } from '@/lib/api/load';
import { parsePaging } from '@/lib/api/paging';
import { toSearchParams } from '@/lib/api/query-string';
import { LoanMovementTable } from '@/modules/lending/loans/components/loan-record-tables';
import { LoanTabList } from '@/modules/lending/loans/components/loan-tab-list';
import { readLoanForTab } from '@/modules/lending/loans/loan-page';
import { LOAN_PAGE_SIZE } from '@/modules/lending/loans/loan-query';
import { historyPath } from '@/modules/lending/loans/loan-rules';
import { listLoanMovements } from '@/modules/lending/loans/loan-service';

interface LoanHistoryPageProps {
  params: Promise<{ loanId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Everything that changed what is owed, the newest first. */
export default async function LoanHistoryPage({ params, searchParams }: LoanHistoryPageProps) {
  const { loanId } = await params;
  const query = toSearchParams(await searchParams);
  const page = await readLoanForTab(loanId);
  if (page === null) return null; // the layout says why
  return (
    <LoanTabList
      title="History"
      description="What changed the loan, the newest first. Interest is added every day and isn't listed here."
      path={historyPath(loanId)}
      query={query}
      read={await load(listLoanMovements(loanId, parsePaging(query, LOAN_PAGE_SIZE)))}
      empty={{
        title: 'Nothing yet',
        description: 'Payouts, repayments and charges show here.',
      }}
    >
      {(movements) => (
        <LoanMovementTable movements={movements} currencyCode={page.loan.currencyCode} />
      )}
    </LoanTabList>
  );
}
