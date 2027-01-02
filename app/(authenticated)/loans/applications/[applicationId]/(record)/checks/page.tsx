import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { compareAmounts } from '@/lib/accounting/money';
import type { ProblemView } from '@/lib/api/problem';
import { load } from '@/lib/api/load';
import { formatBusinessDate } from '@/lib/format';
import { formatMoney } from '@/modules/lending/products/loan-product-rules';
import { readApplicationForTab } from '@/modules/lending/applications/application-page';
import { stagesNow } from '@/modules/lending/applications/application-rules';
import { getAppraisal, getSecurity } from '@/modules/lending/applications/application-service';
import {
  FindingTable,
  SecurityTable,
} from '@/modules/lending/applications/components/review-tables';

/** Why there are no checks to show, where that is no fault. */
const NO_CHECKS: Readonly<Record<string, { title: string; description: string }>> = {
  'lending.application_wrong_state': {
    title: 'No checks',
    description: 'This application ended before it was checked.',
  },
  'lending.policy_not_in_force': {
    title: 'The checks can’t be made yet',
    description: 'The by-laws or the approval rules of this loan are not in force.',
  },
  'lending.core_capital_missing': {
    title: 'The checks can’t be made yet',
    description:
      'The society’s core capital has to be stated and approved first, under Insiders and capital.',
  },
  'lending.appraisal_erased': {
    title: 'The checks were erased',
    description: 'The figures went with the member’s other personal details.',
  },
};
const Unread = ({ problem }: { problem: ProblemView }) => {
  const known = NO_CHECKS[problem.code ?? ''];
  return known ? <EmptyState {...known} /> : <ErrorState problem={problem} />;
};

/** Every rule this loan is held to, with the member's own figures. Read only when somebody opens it,
 * because the platform records each look. */
export default async function ApplicationChecksPage({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  const { applicationId } = await params;
  const page = await readApplicationForTab(applicationId);
  if (page === null) return null; // the layout says why
  if (!page.finances) {
    return (
      <SectionCard title="Checks">
        <ForbiddenState />
      </SectionCard>
    );
  }
  const { amount, approvedAmount } = page.application;
  // Checks that were made are kept for the amount agreed to then. Until then the platform works them
  // out for the amount first asked for, unless it is told of a lower one that a step agreed to.
  const checked = stagesNow(page.detail).some(
    ({ type, status }) => type === 'APPRAISAL' && status === 'PASSED',
  );
  const lowered = approvedAmount !== null && compareAmounts(approvedAmount, amount) !== 0;
  const [appraisal, security] = await Promise.all([
    load(getAppraisal(applicationId, lowered && !checked ? approvedAmount : undefined)),
    load(getSecurity(applicationId)),
  ]);
  const { currencyCode } = page.application;
  return (
    <PageStack>
      <SectionCard
        title="Checks"
        description={
          appraisal.ok
            ? `${appraisal.value.provisional ? 'Worked out now, with today’s figures.' : `As checked on ${formatBusinessDate(appraisal.value.on, 'short')}.`} For a loan of ${formatMoney(appraisal.value.principal, currencyCode)} with about ${formatMoney(appraisal.value.monthlyInstalment, currencyCode)} to pay each month. It was recorded that you looked at this.`
            : undefined
        }
      >
        {appraisal.ok ? (
          <FindingTable appraisal={appraisal.value} />
        ) : (
          <Unread problem={appraisal.problem} />
        )}
      </SectionCard>
      <SectionCard
        title="Security"
        description={
          security.ok && !security.value.met
            ? 'What covers the loan if it isn’t repaid. The application waits at the security step until every line is enough.'
            : 'What covers the loan if it isn’t repaid.'
        }
      >
        {!security.ok ? (
          <Unread problem={security.problem} />
        ) : security.value.security.length === 0 ? (
          <EmptyState title="None needed" description="This product asks for no security." />
        ) : (
          <SecurityTable security={security.value.security} />
        )}
      </SectionCard>
    </PageStack>
  );
}
