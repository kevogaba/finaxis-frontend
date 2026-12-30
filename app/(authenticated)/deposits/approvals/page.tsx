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
import type { DepositApproval } from '@/modules/deposits/approvals/deposit-approval-contract';
import {
  decidableDepositBranches,
  decidableDepositKinds,
  DEPOSIT_APPROVAL_KINDS,
  DEPOSIT_APPROVALS_PATH,
  describeDepositApproval,
} from '@/modules/deposits/approvals/deposit-approval-rules';
import { listDepositApprovals } from '@/modules/deposits/approvals/deposit-approval-service';
import { DepositProblemPage } from '@/modules/deposits/components/deposit-problem';
import { depositsWorkspace } from '@/modules/deposits/deposits-module';
import { formatMoney } from '@/modules/deposits/products/deposit-product-rules';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';

export const metadata: Metadata = { title: 'Approvals' };

interface DepositApprovalsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Everything in Deposits and savings that waits for the reader, each on the page it is decided on. */
export default async function DepositApprovalsPage({ searchParams }: DepositApprovalsPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const kinds = decidableDepositKinds(holder);
  if (kinds.length === 0) {
    return (
      <DepositProblemPage
        eyebrow={`${depositsWorkspace.name} · Approvals`}
        title="Approvals"
        problem={null}
      />
    );
  }
  const query = parseApprovalQuery(params, kinds);
  const [approvals, branches, timeZone] = await Promise.all([
    load(listDepositApprovals(query)),
    getBranchIndexResult(),
    getOrganisationTimeZone(),
  ]);
  if (approvals.ok) {
    const page = lastPageIfPastEnd(approvals.value.page);
    if (page !== null) {
      redirect(
        hrefWith(DEPOSIT_APPROVALS_PATH, params, { page: page === 0 ? null : String(page) }),
      );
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
  /** Whose it is, the account or the product, and where. */
  const about = ({ label, memberId, branchId }: DepositApproval): string[] =>
    [
      memberId && (members.get(memberId)?.displayName ?? `Member ${shortId(memberId)}`),
      label,
      branchId && (branches.entries.get(branchId)?.name ?? `Branch ${shortId(branchId)}`),
    ].filter((line): line is string => typeof line === 'string');
  return (
    <>
      <PageHeader
        eyebrow={depositsWorkspace.name}
        title="Approvals"
        description="Everything in Deposits and savings that waits for a second person. What you asked for yourself is left out."
      />
      <ApprovalList
        approvals={approvals}
        query={query}
        kinds={kinds.map((id) => ({ value: id, label: DEPOSIT_APPROVAL_KINDS[id].label }))}
        where={decidableDepositBranches(holder)}
        branches={branches}
        timeZone={timeZone}
      >
        <ApprovalTable
          label="Deposit approvals table"
          rows={items.map((approval) => ({
            key: `${approval.type}-${approval.recordId}`,
            ...describeDepositApproval(approval),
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
