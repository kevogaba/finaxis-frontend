import { load } from '@/lib/api/load';
import { parsePaging } from '@/lib/api/paging';
import { toSearchParams } from '@/lib/api/query-string';
import { resolveUserNames } from '@/lib/api/lookups';
import { LoanChangeTable } from '@/modules/lending/loans/components/loan-record-tables';
import { LoanTabList } from '@/modules/lending/loans/components/loan-tab-list';
import { readLoanForTab } from '@/modules/lending/loans/loan-page';
import { LOAN_PAGE_SIZE } from '@/modules/lending/loans/loan-query';
import { changesPath } from '@/modules/lending/loans/loan-rules';
import { listLoanChanges } from '@/modules/lending/loans/loan-service';

interface LoanChangesPageProps {
  params: Promise<{ loanId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The plans of payments that a decision replaced. */
export default async function LoanChangesPage({ params, searchParams }: LoanChangesPageProps) {
  const { loanId } = await params;
  const query = toSearchParams(await searchParams);
  const page = await readLoanForTab(loanId);
  if (page === null) return null; // the layout says why
  const changes = await load(listLoanChanges(loanId, parsePaging(query, LOAN_PAGE_SIZE)));
  const people = await resolveUserNames(
    changes.ok ? changes.value.items.map(({ appliedBy }) => appliedBy) : [],
  );
  return (
    <LoanTabList
      title="Changes"
      description="Each time somebody decided to change how this loan is repaid, the newest first."
      path={changesPath(loanId)}
      query={query}
      read={changes}
      empty={{
        title: 'No changes',
        description: 'This loan is repaid as it was first agreed.',
      }}
    >
      {(items) => <LoanChangeTable loanId={loanId} changes={items} people={people} />}
    </LoanTabList>
  );
}
