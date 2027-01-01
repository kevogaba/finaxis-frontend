import Alert from '@mui/material/Alert';
import { DescriptionList } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordProblem, RecordProblemPage } from '@/components/data-display/record-problem';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { compareAmounts } from '@/lib/accounting/money';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { shortId } from '@/lib/format';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { AmountToCheck } from '../components/amount-to-check';
import { KIND_LABELS, reschedules } from '../loans/loan-rules';
import { formatMoney } from '../products/loan-product-rules';
import { readApplicationForTab } from './application-page';
import { decidePath, papersPath, stagesNow, takingPart } from './application-rules';
import { getAppraisal, getSecurity } from './application-service';
import { DecisionForm } from './components/decision-form';
import { FindingTable, PeopleTable, SecurityTable } from './components/review-tables';
import {
  againstTheLaw,
  amountNow,
  amountToCheckProblem,
  checksToSetAside,
  figureItems,
  STAGE_WORDS,
  stageToDecide,
} from './decision-rules';

/** What one person decides at the open step, with everything they decide on above it. The amount is
 * chosen first, because the checks are worked out for it. Server Component. */
export async function DecidePage({
  applicationId,
  asked,
}: {
  applicationId: string;
  /** The amount from the address, to look at instead of what was asked for. */
  asked: string | undefined;
}) {
  const page = await readApplicationForTab(applicationId);
  const stage = page ? stageToDecide(page.detail, page.profile.user_id, page.holder) : undefined;
  if (!page || !stage) {
    return (
      <RecordProblemPage
        eyebrow="Loans · Application"
        title="Decide on a loan"
        problem={null}
        description="There is nothing here for you to decide. Nobody decides on an application that they wrote down or sent, or twice on the same one."
      />
    );
  }
  const { detail, application, holder, profile, context, finances, acts } = page;
  const { currencyCode } = application;
  const now = amountNow(application);
  // New payments of a running loan carry what is owed, so there is nothing to agree to less of.
  const sameLoan = reschedules(application.kind);
  const amount =
    !sameLoan && asked !== undefined && amountToCheckProblem(asked, now) === null ? asked : now;
  const less = compareAmounts(amount, now) < 0 ? amount : null;
  const words = STAGE_WORDS[stage.type];
  const onSecurity = stage.type === 'SECURITY_CONFIRMATION';
  const onChecks = stage.type !== 'EMPLOYER_CONFIRMATION' && !onSecurity;
  const earlier = takingPart({ ...detail, stages: stagesNow(detail) }).filter(
    ({ key }) => key !== 'captured',
  );
  const [members, appraisal, security, people, timeZone] = await Promise.all([
    readMembers([application.memberId], holder),
    onChecks && finances
      ? load(
          getAppraisal(
            applicationId,
            // Without an amount the platform may check the one first asked for, not a lower one
            // that an earlier step agreed to.
            compareAmounts(amount, application.amount) === 0 ? undefined : amount,
          ),
        )
      : null,
    onSecurity ? load(getSecurity(applicationId)) : null,
    readPeople(
      earlier.map(({ by }) => by),
      profile,
    ),
    getOrganisationTimeZone(),
  ]);
  const unlawful = appraisal?.ok === true && againstTheLaw(appraisal.value);
  const uncovered = security?.ok === true && !security.value.met;
  const money = formatMoney(amount, currencyCode);
  return (
    <>
      <PageHeader
        eyebrow={`Loans · Application ${application.number}`}
        title={words.title}
        description={[
          members.get(application.memberId)?.displayName ??
            `Member ${shortId(application.memberId)}`,
          application.productName,
          ...(application.kind === 'NEW' ? [] : [KIND_LABELS[application.kind]]),
          `${formatMoney(now, currencyCode)} over ${application.instalments} payments`,
        ].join(' · ')}
      />
      <PageStack>
        {onChecks && !sameLoan && (
          <SectionCard
            title="Amount"
            description="What the checks and your decision below are about."
          >
            <AmountToCheck
              // A checked amount starts the field again with it.
              key={amount}
              path={decidePath(applicationId)}
              of="asked"
              amount={amount}
              most={now}
              currencyCode={currencyCode}
            />
          </SectionCard>
        )}
        {onChecks && !finances && (
          <Alert severity="info">
            The checks show what the applicant earns and owes, and you don’t have permission to see
            that. You can still decide: a loan that the law is against is refused to everybody.
          </Alert>
        )}
        {appraisal && !appraisal.ok && (
          <RecordProblem subject="The checks" problem={appraisal.problem} />
        )}
        {appraisal?.ok && (
          <>
            {unlawful && (
              <Alert severity="warning">
                The law is against a loan of this amount, and nobody here can set that aside. Check
                a lower amount, send the application back or refuse it.
              </Alert>
            )}
            <SectionCard
              title={`Checks for ${money}`}
              description="It was recorded that you looked at these."
            >
              <FindingTable appraisal={appraisal.value} />
            </SectionCard>
            <SectionCard title="The figures behind them">
              <DescriptionList items={figureItems(appraisal.value)} />
            </SectionCard>
          </>
        )}
        {security && (
          <SectionCard title="Security" description="What covers the loan if it isn’t repaid.">
            {security.ok ? (
              <SecurityTable security={security.value.security} />
            ) : (
              <RecordProblem subject="The security" problem={security.problem} />
            )}
          </SectionCard>
        )}
        {uncovered && (
          <Alert severity="warning">
            The security isn’t enough yet, so it can’t be confirmed. Leave the application waiting
            while the member arranges it, or send it back to change what they ask for. Guarantors
            and property can’t be confirmed in the system yet.
          </Alert>
        )}
        {earlier.length > 0 && (
          <SectionCard
            title="Decided so far"
            description={
              stage.quorum > 1
                ? `${stage.decisions.length} of ${stage.quorum} votes at this step.`
                : undefined
            }
          >
            <PeopleTable
              parts={earlier}
              currencyCode={currencyCode}
              person={people}
              timeZone={timeZone}
            />
          </SectionCard>
        )}
        <SectionCard
          title="Your decision"
          description={
            stage.quorum > 1
              ? `This step takes ${stage.quorum} votes. Each person votes once, and a vote can’t be changed.`
              : 'It can’t be changed afterwards.'
          }
          actions={
            stage.quorum > 1 && acts.papers.includes('MINUTE') ? (
              <NextLink href={papersPath(applicationId)}>Add the minute</NextLink>
            ) : undefined
          }
        >
          <DecisionForm
            // Another amount, or an application that moved on, starts the decision again.
            key={`${application.rowVersion}-${amount}`}
            applicationId={applicationId}
            rowVersion={application.rowVersion}
            stage={stage.type}
            less={less}
            amountText={money}
            yes={!unlawful && !uncovered}
            failed={appraisal?.ok ? checksToSetAside(detail, appraisal.value) : []}
            contextOrganisationId={context.organization.id}
          />
        </SectionCard>
      </PageStack>
    </>
  );
}
