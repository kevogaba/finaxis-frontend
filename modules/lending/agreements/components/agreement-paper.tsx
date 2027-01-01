import Box from '@mui/material/Box';
import type { LoanOffer } from '../../products/loan-product-contract';
import { PaperFacts, PaperPayments } from '../../products/components/loan-cost';
import { formatBusinessDate } from '@/lib/format';
import type { LoanKind } from '../../loans/loan-contract';
import { reschedules } from '../../loans/loan-rules';
import { agreementItems, offerCode } from '../agreement-rules';

export interface AgreementPaperProps {
  offer: LoanOffer;
  organisationName: string;
  applicationNumber: number;
  productName: string;
  /** The number on the member's card; a printed paper never says whose it is. */
  memberNumber: string | null;
  /** How many have to sign for the member. */
  signatures: number;
  kind: LoanKind;
}

const SIGNATURE = {
  display: 'grid',
  gridTemplateColumns: '2fr 2fr 1fr',
  columnGap: '8mm',
  mt: '14mm',
  breakInside: 'avoid',
  '& > div': { borderTop: '1px solid', pt: '1mm' },
} as const;

/** A line to write a name, a signature and a date on. */
function Signature({ who }: { who: string }) {
  return (
    <Box sx={SIGNATURE}>
      <div>{who}: name</div>
      <div>Signature</div>
      <div>Date</div>
    </Box>
  );
}

/** The agreement on A4, with the figures of the offer and nothing that the offer doesn't say. */
export function AgreementPaper({
  offer,
  organisationName,
  applicationNumber,
  productName,
  memberNumber,
  signatures,
  kind,
}: AgreementPaperProps) {
  const sameLoan = reschedules(kind);
  return (
    <>
      <Box sx={{ fontWeight: 700, fontSize: '1.4em' }}>{organisationName}</Box>
      <Box>
        Application {applicationNumber}, offer of {formatBusinessDate(offer.offeredOn, 'long')}.
        Offer code {offerCode(offer)}.
      </Box>
      <Box component="h1" sx={{ fontSize: '1.3em', mt: '6mm', mb: 0 }}>
        {sameLoan ? 'Agreement on new payments' : 'Loan agreement'}
      </Box>
      <Box>
        Borrower:{' '}
        {memberNumber === null ? 'the member of this application' : `member ${memberNumber}`}. Names
        are written by hand below.
      </Box>
      <PaperFacts items={agreementItems(offer, productName, kind)} />
      <Box sx={{ fontWeight: 700 }}>Payments</Box>
      <Box>
        {sameLoan
          ? `As if they started on ${formatBusinessDate(offer.offeredOn, 'long')}. They are worked out again on the day they start, on what is owed then.`
          : `As if the money were paid out on ${formatBusinessDate(offer.offeredOn, 'long')}. The dates move when it is paid out later.`}
      </Box>
      <PaperPayments quote={offer.quote} />
      <Box sx={{ breakInside: 'avoid' }}>
        <Box sx={{ fontWeight: 700 }}>Other conditions</Box>
        <Box sx={{ height: '35mm' }}>
          Any conditions of {organisationName} are attached to this paper or written here.
        </Box>
      </Box>
      <Box>
        The offer stands until {formatBusinessDate(offer.expiresOn, 'long')}. By signing, the
        borrower agrees to {sameLoan ? 'these payments' : 'this loan'} and to the conditions
        attached.
      </Box>
      {Array.from({ length: signatures }, (_each, index) => (
        <Signature key={index} who={signatures === 1 ? 'Borrower' : `Borrower ${index + 1}`} />
      ))}
      <Signature who={`For ${organisationName}`} />
    </>
  );
}
