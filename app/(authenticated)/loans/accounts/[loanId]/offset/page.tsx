import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordProblem, RecordProblemPage } from '@/components/data-display/record-problem';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { isPositiveAmount } from '@/lib/accounting/money';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { NotNow } from '@/modules/lending/components/not-now';
import { findsStaff } from '@/modules/lending/insiders/insider-rules';
import { readLoanForTab } from '@/modules/lending/loans/loan-page';
import { isRunning, overdueOf } from '@/modules/lending/loans/loan-rules';
import { getClearance } from '@/modules/lending/loans/loan-service';
import { OffsetForm } from '@/modules/lending/offsets/components/offset-form';
import { asksOffsetsAt, shareGrounds } from '@/modules/lending/offsets/offset-rules';
import { payingAccounts } from '@/modules/lending/offsets/offset-service';
import { formatMoney } from '@/modules/lending/products/loan-product-rules';
import { readMembers } from '@/modules/members/data-requests/request-service';

const TITLE = 'Pay from deposits or shares';
const EYEBROW = 'Loans · Loan';
export const metadata: Metadata = { title: TITLE };

/** Asks that a member's own money pays their loan. Nothing moves until it is approved. */
export default async function AskOffsetPage({ params }: { params: Promise<{ loanId: string }> }) {
  const { loanId } = await params;
  if (!UUID_PATTERN.test(loanId)) notFound();
  const page = await readLoanForTab(loanId);
  if (!page || !isRunning(page.loan) || !asksOffsetsAt(page.holder, page.loan.branchId)) {
    return (
      <RecordProblemPage
        eyebrow={EYEBROW}
        title={TITLE}
        problem={null}
        description="This is asked for while a loan runs, by somebody who may pay loans from members’ deposits or shares in its branch."
      />
    );
  }
  const { loan, holder, context } = page;
  const members = await readMembers([loan.memberId], holder);
  const grounds = shareGrounds(loan, members.get(loan.memberId)?.status);
  // Shares need the names of who decided, which only somebody who can look for staff can give.
  const withShares = grounds.length > 0 && findsStaff(holder);
  const [clearance, paying] = await Promise.all([
    load(getClearance(loanId)),
    load(payingAccounts(loan, holder, withShares)),
  ]);
  const header = (
    <PageHeader
      eyebrow={EYEBROW}
      title={TITLE}
      description={[loan.loanNumber, loan.productName].join(' · ')}
    />
  );
  if (!clearance.ok || !paying.ok) {
    return (
      <>
        {header}
        {!clearance.ok && (
          <RecordProblem subject="What clears the loan" problem={clearance.problem} />
        )}
        {clearance.ok && !paying.ok && (
          <RecordProblem subject="The member’s accounts" problem={paying.problem} />
        )}
      </>
    );
  }
  const { accounts, more } = paying.value;
  if (accounts.length === 0) {
    return (
      <>
        {header}
        <NotNow
          title="Nothing can pay this loan"
          description="The member has no deposits or savings that can be used now, of those you may ask for. Shares can be used once the loan is late or the member is leaving."
        />
      </>
    );
  }
  const money = (amount: string) => formatMoney(amount, loan.currencyCode);
  const overdue = overdueOf(loan);
  return (
    <>
      {header}
      <PageStack>
        {more && (
          <Alert severity="info">
            Only the member’s first 100 accounts of each kind are shown.
          </Alert>
        )}
        {grounds.length > 0 && !withShares && (
          <Alert severity="info">
            The member’s shares may be able to pay too. Asking for that names the officers who
            decided on it, and your role doesn’t let you look for staff.
          </Alert>
        )}
        <SectionCard
          title="What the member’s own money pays"
          description={
            isPositiveAmount(overdue)
              ? `${money(overdue)} is overdue, and ${money(clearance.value.total)} clears the loan today.`
              : `Nothing is overdue, and ${money(clearance.value.total)} clears the loan today.`
          }
        >
          <OffsetForm
            loanId={loanId}
            currencyCode={loan.currencyCode}
            accounts={accounts}
            clearance={clearance.value.total}
            grounds={withShares ? grounds : []}
            today={fromWireDate(clearance.value.on)}
            contextOrganisationId={context.organization.id}
          />
        </SectionCard>
      </PageStack>
    </>
  );
}
