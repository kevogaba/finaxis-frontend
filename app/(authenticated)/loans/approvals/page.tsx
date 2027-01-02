import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ApprovalList } from '@/components/data-display/approval-list';
import { ApprovalTable } from '@/components/data-display/approval-table';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getBranchIndexResult, getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { parseApprovalQuery } from '@/lib/approval-kinds';
import { shortId } from '@/lib/format';
import type { LoanApproval } from '@/modules/lending/approvals/loan-approval-contract';
import {
  decidableLoanBranches,
  decidableLoanKinds,
  LOAN_APPROVAL_KINDS,
  LOAN_APPROVALS_PATH,
  describeLoanApproval,
} from '@/modules/lending/approvals/loan-approval-rules';
import { listLoanApprovals } from '@/modules/lending/approvals/loan-approval-service';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { loansWorkspace } from '@/modules/lending/loans-module';
import { formatMoney } from '@/modules/lending/products/loan-product-rules';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';

export const metadata: Metadata = { title: 'Approvals' };

interface LoanApprovalsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Everything in Loans that waits for the reader, each on the page it is decided on. */
export default async function LoanApprovalsPage({ searchParams }: LoanApprovalsPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const kinds = decidableLoanKinds(holder);
  if (kinds.length === 0) {
    return (
      <RecordProblemPage
        eyebrow={`${loansWorkspace.name} · Approvals`}
        title="Approvals"
        problem={null}
      />
    );
  }
  const query = parseApprovalQuery(params, kinds);
  const [approvals, branches, timeZone] = await Promise.all([
    load(listLoanApprovals(query)),
    getBranchIndexResult(),
    getOrganisationTimeZone(),
  ]);
  if (approvals.ok) {
    const page = lastPageIfPastEnd(approvals.value.page);
    if (page !== null) {
      redirect(hrefWith(LOAN_APPROVALS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = approvals.ok ? approvals.value.items : [];
  const [members, person] = await Promise.all([
    readMembers(
      items.map(({ memberId }) => memberId).filter((id) => id !== null),
      holder,
    ),
    readPeople(
      items.map(({ requestedBy }) => requestedBy),
      profile,
    ),
  ]);
  /** Whose it is, the loan or the product, and where. */
  const about = ({ label, memberId, branchId }: LoanApproval): string[] =>
    [
      memberId && (members.get(memberId)?.displayName ?? `Member ${shortId(memberId)}`),
      label,
      branchId && (branches.entries.get(branchId)?.name ?? `Branch ${shortId(branchId)}`),
    ].filter((line): line is string => typeof line === 'string');
  return (
    <>
      <PageHeader
        eyebrow={loansWorkspace.name}
        title="Approvals"
        description="Everything in Loans that waits for a second person, besides the applications themselves. What you asked for yourself is left out."
      />
      <ApprovalList
        approvals={approvals}
        query={query}
        kinds={kinds.map((id) => ({ value: id, label: LOAN_APPROVAL_KINDS[id].label }))}
        where={decidableLoanBranches(holder)}
        branches={branches}
        timeZone={timeZone}
      >
        <ApprovalTable
          label="Loan approvals table"
          rows={items.map((approval) => ({
            key: `${approval.type}-${approval.recordId}`,
            ...describeLoanApproval(approval),
            about: about(approval),
            amount:
              approval.amount === null ? '' : formatMoney(approval.amount, approval.currencyCode),
            askedBy: approval.requestedBy === null ? '' : person(approval.requestedBy),
            requestedAt: approval.requestedAt,
          }))}
          timeZone={timeZone}
          now={new Date()}
        />
      </ApprovalList>
    </>
  );
}
