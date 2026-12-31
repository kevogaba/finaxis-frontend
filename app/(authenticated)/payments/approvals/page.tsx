import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ApprovalList } from '@/components/data-display/approval-list';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getBranchIndexResult, getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { parseApprovalQuery } from '@/lib/approval-kinds';
import { shortId } from '@/lib/format';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';
import {
  decidableBranches,
  decidableKinds,
  PAYMENT_APPROVAL_KINDS,
  PAYMENT_APPROVALS_PATH,
} from '@/modules/payments/approvals/approval-rules';
import { listPaymentApprovals } from '@/modules/payments/approvals/approval-service';
import { PaymentApprovalTable } from '@/modules/payments/approvals/components/payment-approval-table';
import { paymentsWorkspace } from '@/modules/payments/payments-module';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { employerNames } from '@/modules/payments/receipts/receipt-service';

export const metadata: Metadata = { title: 'Approvals' };

interface PaymentApprovalsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const ids = (values: readonly (string | null)[]) => values.filter((id) => id !== null);

/** Everything in Payments that waits for the reader's decision, each on the page it is decided on. */
export default async function PaymentApprovalsPage({ searchParams }: PaymentApprovalsPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const kinds = decidableKinds(holder);
  if (kinds.length === 0) {
    return <PaymentsProblem section="Approvals" title="Approvals" problem={null} />;
  }
  const query = parseApprovalQuery(params, kinds);
  const [approvals, branches, timeZone] = await Promise.all([
    load(listPaymentApprovals(query)),
    getBranchIndexResult(),
    getOrganisationTimeZone(),
  ]);
  if (approvals.ok) {
    const page = lastPageIfPastEnd(approvals.value.page);
    if (page !== null) {
      redirect(
        hrefWith(PAYMENT_APPROVALS_PATH, params, { page: page === 0 ? null : String(page) }),
      );
    }
  }
  const items = approvals.ok ? approvals.value.items : [];
  const [members, employers, person] = await Promise.all([
    readMembers(ids(items.map(({ memberId }) => memberId)), holder),
    employerNames(ids(items.map(({ employerId }) => employerId)), holder),
    readPeople(
      items.map(({ requestedBy }) => requestedBy),
      profile,
    ),
  ]);
  const branchLabel = (id: string) => branches.entries.get(id)?.name ?? `Branch ${shortId(id)}`;
  return (
    <>
      <PageHeader
        eyebrow={paymentsWorkspace.name}
        title="Approvals"
        description="Everything in Payments that waits for a second person. Cash above a teller’s limit is first, because somebody may be at the counter. Then the oldest."
      />
      <ApprovalList
        approvals={approvals}
        query={query}
        kinds={kinds.map((id) => ({ value: id, label: PAYMENT_APPROVAL_KINDS[id].label }))}
        where={decidableBranches(holder)}
        branches={branches}
        timeZone={timeZone}
      >
        <PaymentApprovalTable
          approvals={items}
          members={members}
          employers={employers}
          branchLabel={branchLabel}
          person={person}
          timeZone={timeZone}
          now={new Date()}
        />
      </ApprovalList>
    </>
  );
}
