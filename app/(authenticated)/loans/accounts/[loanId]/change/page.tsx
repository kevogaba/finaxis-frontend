import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { UUID_PATTERN } from '@/lib/api/wire';
import { capturesAt } from '@/modules/lending/applications/application-rules';
import { changeChoices } from '@/modules/lending/changes/change-rules';
import { ChooseChangeForm } from '@/modules/lending/changes/components/choose-change-form';
import { readLoanForTab } from '@/modules/lending/loans/loan-page';
import { isLate, isRunning } from '@/modules/lending/loans/loan-rules';

const TITLE = 'Change this loan';
const EYEBROW = 'Loans · Loan';
export const metadata: Metadata = { title: TITLE };

/** What a member needs of a running loan. Each choice is an application of its own. */
export default async function ChangeLoanPage({ params }: { params: Promise<{ loanId: string }> }) {
  const { loanId } = await params;
  if (!UUID_PATTERN.test(loanId)) notFound();
  const page = await readLoanForTab(loanId);
  if (!page || !isRunning(page.loan) || !capturesAt(page.holder, page.loan.branchId)) {
    return (
      <RecordProblemPage
        eyebrow={EYEBROW}
        title={TITLE}
        problem={null}
        description="A change is asked for while a loan runs, by somebody who may write applications down in its branch."
      />
    );
  }
  const { loan } = page;
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title={TITLE}
        description={[loan.loanNumber, loan.productName].join(' · ')}
      />
      <PageStack>
        {isLate(loan) && (
          <Alert severity="info">
            This loan is late, so it can’t be paid off with another loan. The overdue payments have
            to be settled first.
          </Alert>
        )}
        <SectionCard
          title="A new application"
          description="It is decided on like any other loan, and the member signs for it. Nothing changes until then."
        >
          <ChooseChangeForm loanId={loanId} choices={changeChoices(loan)} />
        </SectionCard>
      </PageStack>
    </>
  );
}
