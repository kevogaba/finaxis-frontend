import { redirect } from 'next/navigation';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { applyPath, capturesAt } from '@/modules/lending/applications/application-rules';
import { LoanTable } from '@/modules/lending/loans/components/loan-table';
import { LOAN_PAGE_SIZE } from '@/modules/lending/loans/loan-query';
import {
  LOAN_VIEW,
  memberLoansPath,
  SCOPED_LOANS_NOTE,
  viewsLoans,
} from '@/modules/lending/loans/loan-rules';
import { listLoans } from '@/modules/lending/loans/loan-service';
import { getMember } from '@/modules/members/record/member-record-service';

/** The member's loans, running and finished, the newest first. */
export default async function MemberLoansPage({
  params,
  searchParams,
}: {
  params: Promise<{ memberId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { memberId } = await params;
  const query = toSearchParams(await searchParams);
  const [member, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    getCurrentContextProfile(),
  ]);
  if (!member.ok || selected.kind !== 'resolved') return null; // the layout renders the failure
  const holder = permissionHolder(selected.profile);
  if (!viewsLoans(holder)) {
    return (
      <Paper>
        <ForbiddenState />
      </Paper>
    );
  }
  const loans = await load(listLoans({ memberId, ...parsePaging(query, LOAN_PAGE_SIZE) }));
  if (!loans.ok) {
    return (
      <Paper>
        <ErrorState problem={loans.problem} />
      </Paper>
    );
  }
  const { items, page } = loans.value;
  const lastPage = lastPageIfPastEnd(page);
  if (lastPage !== null) {
    redirect(
      hrefWith(memberLoansPath(memberId), query, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }
  return (
    <SectionCard
      title="Loans"
      description={canTenantWide(holder, LOAN_VIEW) ? undefined : SCOPED_LOANS_NOTE}
      actions={
        capturesAt(holder, member.value.homeBranchId) ? (
          <Button component={NextLink} href={applyPath(memberId)} variant="outlined">
            New application
          </Button>
        ) : undefined
      }
    >
      {items.length === 0 ? (
        <EmptyState title="No loans" description="This member has had no loan yet." />
      ) : (
        <>
          <LoanTable loans={items} />
          <TablePaginationBar page={page} />
        </>
      )}
    </SectionCard>
  );
}
