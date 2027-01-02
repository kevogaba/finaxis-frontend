import { notFound } from 'next/navigation';
import { canTenantWide } from '@/auth/permissions';
import { RecordProblem, RecordProblemPage } from '@/components/data-display/record-problem';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { changeKindOf } from '../changes/change-rules';
import { ownTerms } from '../changes/change-service';
import { reschedules } from '../loans/loan-rules';
import { getLoan } from '../loans/loan-service';
import { getLoanVersion } from '../products/loan-product-service';
import { readApplicationForTab } from './application-page';
import { requestPath } from './application-rules';
import { draftValues } from './application-schemas';
import { getFinances } from './application-service';
import { EditApplicationForm, type EditedPart } from './components/application-forms';

const TITLES: Record<EditedPart, string> = {
  loan: 'Change the loan',
  income: 'Change the income',
  'other-loans': 'Change the other loans',
};

/** One part of a draft, for the person who wrote it down. Server Component. */
export async function EditApplicationPage({
  applicationId,
  part,
}: {
  applicationId: string;
  part: EditedPart;
}) {
  if (!UUID_PATTERN.test(applicationId)) notFound();
  const title = TITLES[part];
  const page = await readApplicationForTab(applicationId);
  if (!page?.acts.edit) {
    return (
      <RecordProblemPage
        eyebrow="Loans · Application"
        title={title}
        problem={null}
        description="Only the person who wrote an application down can change it, and only before it is sent for review."
      />
    );
  }
  const { application, holder, context } = page;
  const kind = changeKindOf(application.kind);
  const [finances, version, changed] = await Promise.all([
    part === 'loan' ? null : load(getFinances(applicationId)),
    canTenantWide(holder, 'loan_product.view') ? load(getLoanVersion(application.versionId)) : null,
    application.changesLoanId === null ? null : load(getLoan(application.changesLoanId)),
  ]);
  const header = (
    <PageHeader
      eyebrow={`Loans · Application ${application.number}`}
      title={title}
      description={application.productName}
    />
  );
  if (finances !== null && !finances.ok) {
    return (
      <>
        {header}
        <RecordProblem subject="What the applicant earns and owes" problem={finances.problem} />
      </>
    );
  }
  return (
    <>
      {header}
      <SectionCard
        title={part === 'loan' ? 'The loan' : part === 'income' ? 'Income' : 'Other loans'}
      >
        <EditApplicationForm
          // A version that moved on starts the form again with what is stored now.
          key={application.rowVersion}
          applicationId={applicationId}
          rowVersion={application.rowVersion}
          part={part}
          defaults={draftValues(application, finances?.value ?? null)}
          currencyCode={application.currencyCode}
          loan={
            !version?.ok
              ? undefined
              : kind !== null && reschedules(kind)
                ? changed?.ok
                  ? ownTerms(kind, changed.value, version.value)
                  : undefined
                : {
                    versionId: version.value.id,
                    currencyCode: application.currencyCode,
                    rules: version.value.rules,
                  }
          }
          reloadHref={requestPath(applicationId)}
          contextOrganisationId={context.organization.id}
        />
      </SectionCard>
    </>
  );
}
