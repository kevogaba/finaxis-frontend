import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordProblem, RecordProblemPage } from '@/components/data-display/record-problem';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import {
  keptBackText,
  offerCode,
  recordsSigning,
} from '@/modules/lending/agreements/agreement-rules';
import { agreementSigners, getOffer } from '@/modules/lending/agreements/agreement-service';
import { SigningForm } from '@/modules/lending/agreements/components/signing-form';
import { readApplicationForTab } from '@/modules/lending/applications/application-page';
import { reschedules } from '@/modules/lending/loans/loan-rules';

const TITLE = 'Record the signing';
export const metadata: Metadata = { title: TITLE };

/** The agreement as the member signed it. */
export default async function SigningPage({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  const { applicationId } = await params;
  if (!UUID_PATTERN.test(applicationId)) notFound();
  const page = await readApplicationForTab(applicationId);
  if (!page || !recordsSigning(page.application, page.holder)) {
    return (
      <RecordProblemPage
        eyebrow="Loans · Application"
        title={TITLE}
        problem={null}
        description="There is nothing to sign here now. An offer is signed in the member's home branch, until its last day."
      />
    );
  }
  const { application, context } = page;
  const [offer, signers] = await Promise.all([
    load(getOffer(applicationId)),
    load(agreementSigners(application.memberId)),
  ]);
  const kept = offer.ok ? keptBackText(offer.value) : null;
  return (
    <>
      <PageHeader
        eyebrow={`Loans · Application ${application.number}`}
        title={TITLE}
        description={
          reschedules(application.kind)
            ? 'The member agrees to the offer, and the new payments are then ready to start.'
            : 'The member agrees to the offer, and the loan is then ready to pay out.'
        }
      />
      {!offer.ok ? (
        <RecordProblem subject="The offer" problem={offer.problem} />
      ) : !signers.ok ? (
        <RecordProblem subject="Who signs for the member" problem={signers.problem} />
      ) : (
        <PageStack>
          {kept && <Alert severity="info">{kept}</Alert>}
          <SectionCard
            title="The signed agreement"
            description={`A PDF or a photo of the paper with offer code ${offerCode(offer.value)}.`}
          >
            <SigningForm
              applicationId={applicationId}
              rowVersion={application.rowVersion}
              signers={signers.value.signers}
              required={signers.value.required}
              contextOrganisationId={context.organization.id}
            />
          </SectionCard>
        </PageStack>
      )}
    </>
  );
}
