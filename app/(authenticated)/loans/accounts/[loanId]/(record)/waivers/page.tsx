import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { parsePaging } from '@/lib/api/paging';
import { toSearchParams } from '@/lib/api/query-string';
import { LoanTabList } from '@/modules/lending/loans/components/loan-tab-list';
import { readLoanForTab } from '@/modules/lending/loans/loan-page';
import { LOAN_PAGE_SIZE } from '@/modules/lending/loans/loan-query';
import { WaiverTable } from '@/modules/lending/waivers/components/waiver-table';
import { waiversPath } from '@/modules/lending/waivers/waiver-rules';
import { listWaivers } from '@/modules/lending/waivers/waiver-service';

interface LoanWaiversPageProps {
  params: Promise<{ loanId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** What somebody asked not to collect of this loan, and what became of it. */
export default async function LoanWaiversPage({ params, searchParams }: LoanWaiversPageProps) {
  const { loanId } = await params;
  const query = toSearchParams(await searchParams);
  const page = await readLoanForTab(loanId);
  if (page === null) return null; // the layout says why
  const waivers = await load(listWaivers({ loanId, ...parsePaging(query, LOAN_PAGE_SIZE) }));
  const [people, timeZone] = await Promise.all([
    resolveUserNames(waivers.ok ? waivers.value.items.map(({ proposedBy }) => proposedBy) : []),
    getOrganisationTimeZone(),
  ]);
  return (
    <LoanTabList
      title="Waivers"
      description="Penalties, interest and fees that somebody asked not to collect, the newest first."
      path={waiversPath(loanId)}
      query={query}
      read={waivers}
      empty={{
        title: 'No waivers',
        description: 'Nobody asked to waive anything of this loan.',
      }}
    >
      {(items) => <WaiverTable waivers={items} people={people} timeZone={timeZone} />}
    </LoanTabList>
  );
}
