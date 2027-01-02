import Alert from '@mui/material/Alert';
import Paper from '@mui/material/Paper';
import { DescriptionList } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordProblem, RecordProblemPage } from '@/components/data-display/record-problem';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { compareAmounts } from '@/lib/accounting/money';
import { load } from '@/lib/api/load';
import { shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { depositsToday } from '@/modules/deposits/products/deposit-product-service';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { readApplicationForTab } from '../applications/application-page';
import { AmountToCheck } from '../components/amount-to-check';
import { formatMoney } from '../products/loan-product-rules';
import { payoutRefusal } from './agreement-explained';
import { partProblem, PAYER_BARS, payoutItems, payOutPath, paysAt } from './agreement-rules';
import { approvedWays, getPayoutOutlook } from './agreement-service';
import { PayOutForm } from './components/pay-out-form';

const TITLE = 'Pay out';

/** A page with no form on it, because the form could only be refused. */
function NotNow({ title, description }: { title: string; description: string }) {
  return (
    <Paper>
      <EmptyState title={title} description={description} />
    </Paper>
  );
}

/** Pays an agreed loan out, or the next part of it. Server Component. */
export async function PayOutPage({
  applicationId,
  asked,
}: {
  applicationId: string;
  /** The amount from the address, for a part. */
  asked: string | undefined;
}) {
  const page = await readApplicationForTab(applicationId);
  if (!page || !paysAt(page.application, page.holder)) {
    return (
      <RecordProblemPage
        eyebrow="Loans · Application"
        title={TITLE}
        problem={null}
        description="There is nothing for you to pay out here. A loan is paid out once the member agreed to it, by somebody with the permission in its branch."
      />
    );
  }
  const { application, holder, context, profile } = page;
  const [members, branches] = await Promise.all([
    readMembers([application.memberId], holder),
    resolveBranchNames([application.branchId], profile),
  ]);
  const header = (
    <PageHeader
      eyebrow={`Loans · Application ${application.number}`}
      title={TITLE}
      description={[
        members.get(application.memberId)?.displayName ?? `Member ${shortId(application.memberId)}`,
        application.productName,
      ].join(' · ')}
    />
  );
  if (context.branch?.id !== application.branchId) {
    const branch = branches.get(application.branchId) ?? 'the branch of this loan';
    return (
      <>
        {header}
        <NotNow
          title="Select another branch first"
          description={`This loan is kept at ${branch}. Select that branch at the top of the page, then come back.`}
        />
      </>
    );
  }
  // A part that can't be paid at all is looked at as the whole.
  const whole = await load(getPayoutOutlook(applicationId));
  const available = whole.ok ? whole.value.available : '0';
  const part =
    whole.ok &&
    whole.value.partsAllowed &&
    asked !== undefined &&
    partProblem(asked, available) === null &&
    compareAmounts(asked, available) < 0
      ? asked
      : null;
  const read = part === null ? whole : await load(getPayoutOutlook(applicationId, part));
  const [today, accounts] = await Promise.all([
    depositsToday(holder),
    approvedWays(application.memberId, holder),
  ]);
  if (!whole.ok) {
    const refusal = payoutRefusal(whole.problem.code);
    return (
      <>
        {header}
        {refusal === null ? (
          <RecordProblem subject="The loan" problem={whole.problem} />
        ) : (
          <NotNow title="This can’t be paid out now" description={refusal} />
        )}
      </>
    );
  }
  const { payerBar, partsAllowed, currencyCode } = whole.value;
  if (payerBar !== null) {
    return (
      <>
        {header}
        <NotNow title="Somebody else has to pay this out" description={PAYER_BARS[payerBar]} />
      </>
    );
  }
  const amount = part ?? available;
  return (
    <>
      {header}
      <PageStack>
        {partsAllowed && (
          <SectionCard
            title="How much"
            description={`${formatMoney(available, currencyCode)} is left to pay out. This loan can be paid out in parts.`}
          >
            <AmountToCheck
              // Another amount starts the field again with it.
              key={amount}
              path={payOutPath(applicationId)}
              of="left"
              amount={amount}
              most={available}
              currencyCode={currencyCode}
            />
          </SectionCard>
        )}
        {!read.ok ? (
          <Alert severity="warning">
            {payoutRefusal(read.problem.code) ?? read.problem.message}
          </Alert>
        ) : (
          <>
            <SectionCard
              title="What is paid out"
              description="Checked again today: the member still qualifies."
            >
              <DescriptionList items={payoutItems(read.value, today)} />
            </SectionCard>
            <SectionCard
              title="Where the money goes"
              description="A loan is never paid in cash. Money paid into savings can be taken out at the till."
            >
              <PayOutForm
                key={`${application.rowVersion}-${amount}`}
                applicationId={applicationId}
                rowVersion={application.rowVersion}
                part={part}
                netText={formatMoney(read.value.net, currencyCode)}
                accounts={accounts}
                contextOrganisationId={context.organization.id}
              />
            </SectionCard>
          </>
        )}
      </PageStack>
    </>
  );
}
