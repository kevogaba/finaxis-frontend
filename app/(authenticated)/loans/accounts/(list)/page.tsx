import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import type { ToolbarField } from '@/components/data-display/list-toolbar';
import { RecordProblem } from '@/components/data-display/record-problem';
import { PageHeader } from '@/components/shell/page-header';
import { viewableBranchOptions, withAppliedBranch } from '@/lib/api/branch-options';
import { load } from '@/lib/api/load';
import { getBranchIndexResult } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { LoanList, selectField } from '@/modules/lending/loans/components/loan-list';
import { LoanTable } from '@/modules/lending/loans/components/loan-table';
import { LOAN_STATUSES } from '@/modules/lending/loans/loan-contract';
import { LOAN_NUMBER_MAX, parseLoanQuery } from '@/modules/lending/loans/loan-query';
import {
  BRANCHES_CAPPED_NOTE,
  LOANS_PATH,
  LOAN_VIEW,
  SCOPED_LOANS_NOTE,
  STATUS_LABELS,
  viewsLoans,
} from '@/modules/lending/loans/loan-rules';
import { listLoans, loanProductChoices } from '@/modules/lending/loans/loan-service';
import { readMembers } from '@/modules/members/data-requests/request-service';

export const metadata: Metadata = { title: 'Loans' };

interface LoansPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Every loan that was paid out, a page at a time, in the branches the reader may view. */
export default async function LoansPage({ searchParams }: LoansPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseLoanQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const header = (
    <PageHeader
      eyebrow="Loans"
      title="Loans"
      description="Every loan that was paid out: what is still owed and when the next payment is due."
    />
  );
  if (!viewsLoans(holder)) {
    return (
      <>
        {header}
        <RecordProblem subject="Loans" problem={null} />
      </>
    );
  }
  const [loans, branches, products] = await Promise.all([
    load(listLoans(query)),
    getBranchIndexResult(),
    loanProductChoices(holder),
  ]);
  const lastPage = loans.ok ? lastPageIfPastEnd(loans.value.page) : null;
  if (lastPage !== null) {
    redirect(hrefWith(LOANS_PATH, params, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  const items = loans.ok ? loans.value.items : [];
  const members = await readMembers(
    items.map(({ memberId }) => memberId),
    holder,
  );
  const scoped = !canTenantWide(holder, LOAN_VIEW);
  const branchOptions = withAppliedBranch(
    viewableBranchOptions(holder, LOAN_VIEW, branches.entries),
    query.branchId ?? null,
  );
  const fields: ToolbarField[] = [
    {
      kind: 'search',
      name: 'number',
      label: 'Loan number',
      placeholder: 'The whole number',
      maxLength: LOAN_NUMBER_MAX,
    },
    ...selectField(
      'product_id',
      'Product',
      'All products',
      (products?.products ?? []).map(({ id, name }) => ({ value: id, label: name })),
    ),
    ...selectField(
      'branch_id',
      'Branch',
      scoped ? 'All your branches' : 'All branches',
      branchOptions,
    ),
    ...selectField(
      'status',
      'Status',
      'All statuses',
      LOAN_STATUSES.map((value) => ({ value, label: STATUS_LABELS[value] })),
    ),
  ];
  const filtered = [query.number, query.productId, query.branchId, query.status].some(
    (value) => value !== undefined,
  );
  return (
    <>
      {header}
      <LoanList
        loans={loans}
        noun="loan"
        fields={fields}
        notes={[
          scoped && SCOPED_LOANS_NOTE,
          branches.capped && BRANCHES_CAPPED_NOTE,
          products?.more && 'Only the first 100 products are listed in the Product filter.',
        ]}
        ofBranch={query.branchId !== undefined}
        empty={{
          title: 'No loans',
          description: filtered
            ? "No loans match. A loan number is matched whole. To find a member's loans, open the member."
            : 'A loan shows here once it is paid out, or brought in with the opening balances.',
        }}
      >
        <LoanTable loans={items} members={members} />
      </LoanList>
    </>
  );
}
