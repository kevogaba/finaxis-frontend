import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordProblem, RecordProblemPage } from '@/components/data-display/record-problem';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { NotNow } from '@/modules/lending/components/not-now';
import { readLoanForTab } from '@/modules/lending/loans/loan-page';
import { isRunning } from '@/modules/lending/loans/loan-rules';
import { WaiverForm } from '@/modules/lending/waivers/components/waiver-form';
import { asksWaiversAt, owedOf, waivableKinds } from '@/modules/lending/waivers/waiver-rules';
import { listWaivers } from '@/modules/lending/waivers/waiver-service';

const TITLE = 'Ask for a waiver';
const EYEBROW = 'Loans · Loan';
export const metadata: Metadata = { title: TITLE };

/** Asks that a member need not pay a penalty, interest or a fee. Nothing changes until it is approved. */
export default async function AskWaiverPage({ params }: { params: Promise<{ loanId: string }> }) {
  const { loanId } = await params;
  if (!UUID_PATTERN.test(loanId)) notFound();
  const page = await readLoanForTab(loanId);
  if (!page || !isRunning(page.loan) || !asksWaiversAt(page.holder, page.loan.branchId)) {
    return (
      <RecordProblemPage
        eyebrow={EYEBROW}
        title={TITLE}
        problem={null}
        description="A waiver is asked for while a loan runs, by somebody with the permission to ask for waivers in its branch."
      />
    );
  }
  const { loan, context } = page;
  // At most one for each part, so one page holds them all.
  const waiting = await load(listWaivers({ loanId, status: 'PENDING', page: 0, size: 20 }));
  const header = (
    <PageHeader
      eyebrow={EYEBROW}
      title={TITLE}
      description={[loan.loanNumber, loan.productName].join(' · ')}
    />
  );
  if (!waiting.ok) {
    return (
      <>
        {header}
        <RecordProblem subject="What waits already" problem={waiting.problem} />
      </>
    );
  }
  const kinds = waivableKinds(
    loan,
    waiting.value.items.map(({ kind }) => kind),
  );
  if (kinds.length === 0) {
    return (
      <>
        {header}
        <NotNow
          title="Nothing to ask for"
          description={
            waiting.value.items.length > 0
              ? 'What is owed besides the loan itself waits for a decision already. Look under Waivers on the loan.'
              : 'No penalty, interest or fee is owed on this loan today. What the member borrowed is never waived.'
          }
        />
      </>
    );
  }
  return (
    <>
      {header}
      <PageStack>
        <SectionCard
          title="What the member need not pay"
          description="What they borrowed is never waived. Nothing changes until a second person approves this."
        >
          <WaiverForm
            loanId={loanId}
            parts={kinds.map((kind) => ({ kind, owed: owedOf(kind, loan) }))}
            currencyCode={loan.currencyCode}
            contextOrganisationId={context.organization.id}
          />
        </SectionCard>
      </PageStack>
    </>
  );
}
