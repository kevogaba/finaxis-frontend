import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import { DescriptionList } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { PrintSheet } from '@/components/data-display/print-sheet';
import { RecordProblem } from '@/components/data-display/record-problem';
import { SectionCard } from '@/components/data-display/section-card';
import { load } from '@/lib/api/load';
import { formatBusinessDate } from '@/lib/format';
import {
  agreementItems,
  hasOffer,
  offerCode,
  returnedNote,
} from '@/modules/lending/agreements/agreement-rules';
import {
  agreementSigners,
  getOffer,
  payoutsOfApplication,
} from '@/modules/lending/agreements/agreement-service';
import { AgreementPaper } from '@/modules/lending/agreements/components/agreement-paper';
import { readApplicationForTab } from '@/modules/lending/applications/application-page';
import { LoanPayoutTable } from '@/modules/lending/loans/components/loan-record-tables';
import { reschedules } from '@/modules/lending/loans/loan-rules';
import { QuotePayments } from '@/modules/lending/products/components/loan-cost';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { viewsPayouts } from '@/modules/payments/payments-permissions';
import { payoutPath } from '@/modules/payments/payouts/payout-rules';

/** What was offered, to print for the member, and how it was paid out. */
export default async function OfferPage({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  const { applicationId } = await params;
  const page = await readApplicationForTab(applicationId);
  if (page === null) return null; // the layout says why
  const { application, holder, context } = page;
  if (!hasOffer(application)) notFound();
  const sameLoan = reschedules(application.kind);
  const agreed = application.status === 'ACCEPTED' || application.status === 'DISBURSED';
  const [read, payouts, signers, members] = await Promise.all([
    load(getOffer(applicationId)),
    agreed && !sameLoan ? payoutsOfApplication(applicationId) : [],
    application.status === 'OFFERED' ? load(agreementSigners(application.memberId)) : null,
    readMembers([application.memberId], holder),
  ]);
  if (!read.ok) return <RecordProblem subject="The offer" problem={read.problem} />;
  const offer = read.value;
  const cameBack = returnedNote(application, payouts ?? []);
  return (
    <PageStack>
      {signers?.ok === false && (
        <Alert severity="warning">
          Who has to sign for this member couldn’t be read, so the agreement can’t be printed yet.
          Reload the page.
        </Alert>
      )}
      {cameBack && <Alert severity="warning">{cameBack}</Alert>}
      {payouts === null && (
        <Alert severity="warning">
          How this loan was paid out couldn’t be read. Reload the page.
        </Alert>
      )}
      {payouts !== null && payouts.length > 0 && (
        <SectionCard title="Payouts">
          <LoanPayoutTable
            payouts={payouts}
            currencyCode={application.currencyCode}
            payoutHref={viewsPayouts(holder) ? payoutPath : null}
          />
        </SectionCard>
      )}
      <SectionCard
        title="The offer"
        description={`Made on ${formatBusinessDate(offer.offeredOn, 'short')}. Offer code ${offerCode(offer)}, which the printed agreement carries too.`}
        actions={
          signers?.ok ? (
            <PrintSheet label="Print the agreement">
              <AgreementPaper
                offer={offer}
                organisationName={context.organization.name}
                applicationNumber={application.number}
                productName={application.productName}
                memberNumber={members.get(application.memberId)?.memberNumber ?? null}
                kind={application.kind}
                signatures={signers.value.required ?? 1}
              />
            </PrintSheet>
          ) : undefined
        }
      >
        <DescriptionList items={agreementItems(offer, application.productName, application.kind)} />
      </SectionCard>
      <QuotePayments
        quote={offer.quote}
        description={
          sameLoan
            ? 'As if they started on the day of the offer. They are worked out again on the day they start, on what is owed then.'
            : 'As if the money were paid out on the day of the offer. The dates move when it is paid out later.'
        }
      />
    </PageStack>
  );
}
