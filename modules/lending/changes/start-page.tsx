import { DescriptionList } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordProblem, RecordProblemPage } from '@/components/data-display/record-problem';
import { RuleChangesTable } from '@/components/data-display/rule-changes-table';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { compareAmounts, convertAmount } from '@/lib/accounting/money';
import { load } from '@/lib/api/load';
import { formatBusinessDate, shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { startsAt } from '../agreements/agreement-rules';
import { getOffer } from '../agreements/agreement-service';
import { readApplicationForTab } from '../applications/application-page';
import { NotNow } from '../components/not-now';
import { isRunning, KIND_LABELS } from '../loans/loan-rules';
import { getLoan } from '../loans/loan-service';
import { carriedItems, changeKindOf, paymentChanges, toCover } from './change-rules';
import { StartPayments } from './components/start-payments';

const TITLE = 'Start the new payments';

/** Gives a running loan the payments its member agreed to. No money moves. Server Component. */
export async function StartPage({ applicationId }: { applicationId: string }) {
  const page = await readApplicationForTab(applicationId);
  const kind = page ? changeKindOf(page.application.kind) : null;
  const loanId = page?.application.changesLoanId ?? null;
  if (!page || kind === null || loanId === null || !startsAt(page.application, page.holder)) {
    return (
      <RecordProblemPage
        eyebrow="Loans · Application"
        title={TITLE}
        problem={null}
        description="There is nothing for you to start here. New payments start once the member agreed to them, by somebody with the permission to pay loans out in the loan’s branch."
      />
    );
  }
  const { application, holder, context, profile } = page;
  const [members, branches, loan, offer] = await Promise.all([
    readMembers([application.memberId], holder),
    resolveBranchNames([application.branchId], profile),
    load(getLoan(loanId)),
    load(getOffer(applicationId)),
  ]);
  const header = (
    <PageHeader
      eyebrow={`Loans · Application ${application.number}`}
      title={TITLE}
      description={[
        members.get(application.memberId)?.displayName ?? `Member ${shortId(application.memberId)}`,
        KIND_LABELS[kind],
        ...(loan.ok ? [loan.value.loanNumber] : []),
      ].join(' · ')}
    />
  );
  const notNow = (title: string, description: string) => (
    <>
      {header}
      <NotNow title={title} description={description} />
    </>
  );
  if (context.branch?.id !== application.branchId) {
    const branch = branches.get(application.branchId) ?? 'the branch of this loan';
    return notNow(
      'Select another branch first',
      `This loan is kept at ${branch}. Select that branch at the top of the page, then come back.`,
    );
  }
  if (!loan.ok || !offer.ok) {
    return (
      <>
        {header}
        {!loan.ok && <RecordProblem subject="The loan" problem={loan.problem} />}
        {!offer.ok && <RecordProblem subject="The offer" problem={offer.problem} />}
      </>
    );
  }
  if (!isRunning(loan.value)) {
    return notNow(
      'This loan no longer runs',
      'It was repaid or undone since, so there are no payments to change. Withdraw the application.',
    );
  }
  const needed = convertAmount(toCover(kind, loan.value), '1', application.currencyCode);
  if (application.approvedAmount !== null && compareAmounts(needed, application.approvedAmount) > 0)
    return notNow(
      'More is owed now than was approved',
      'Interest or charges were added since. Withdraw the application and write a new one for more.',
    );
  return (
    <>
      {header}
      <PageStack>
        <SectionCard
          title="What changes"
          description={`The new payments are those of the offer of ${formatBusinessDate(offer.value.offeredOn, 'short')}. Once started, they are worked out again from today on what is owed today.`}
        >
          <RuleChangesTable
            changes={paymentChanges(loan.value, offer.value)}
            label="The payments"
            subject="Payments"
            afterLabel="New payments"
          />
        </SectionCard>
        <SectionCard title="What is repaid" description="No money moves.">
          <DescriptionList items={carriedItems(kind, loan.value)} />
        </SectionCard>
        <StartPayments
          applicationId={applicationId}
          rowVersion={application.rowVersion}
          contextOrganisationId={context.organization.id}
        />
      </PageStack>
    </>
  );
}
