import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { ErrorState } from '@/components/data-display/error-state';
import NextLink from '@/components/navigation/next-link';
import { isPositiveAmount, trimTrailingZeros } from '@/lib/accounting/money';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { OpeningDetailFormPage } from '@/modules/accounting/opening-balances/components/opening-detail-form-page';
import { parseOpeningLinePaging } from '@/modules/accounting/opening-balances/opening-query';
import { LoanOpeningWizard } from '@/modules/lending/openings/components/loan-opening-wizard';
import type { LoanOpeningLine } from '@/modules/lending/openings/loan-opening-contract';
import { backToOpeningLoans } from '@/modules/lending/openings/loan-opening-rules';
import type { LoanDetailsValues } from '@/modules/lending/openings/loan-opening-schemas';
import { findLoanOpening } from '@/modules/lending/openings/loan-opening-service';

export const metadata: Metadata = { title: 'Edit loan' };

interface EditLoanPageProps {
  params: Promise<{ batchId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const dayOrBlank = (date: string | null) => (date === null ? '' : fromWireDate(date));
const moneyOrBlank = (amount: string) => (isPositiveAmount(amount) ? amount : '');

const valuesOf = (line: LoanOpeningLine): LoanDetailsValues => ({
  paidOutOn: fromWireDate(line.paidOutOn),
  originalPrincipal: line.originalPrincipal,
  principal: line.principal,
  accruedInterest: moneyOrBlank(line.accruedInterest),
  fees: moneyOrBlank(line.fees),
  penalties: moneyOrBlank(line.penalties),
  principalOverdue: moneyOrBlank(line.principalOverdue),
  interestOverdue: moneyOrBlank(line.interestOverdue),
  overdueSince: dayOrBlank(line.overdueSince),
  annualRate: trimTrailingZeros(line.annualRate),
  instalmentsLeft: String(line.instalmentsLeft),
  nextDueOn: dayOrBlank(line.nextDueOn),
  timesRestructured: line.timesRestructured === 0 ? '' : String(line.timesRestructured),
  pledgedAmount: moneyOrBlank(line.pledgedAmount),
});

/** One loan of a draft, found on the page of the list it was opened from. */
export default async function EditLoanPage({ params, searchParams }: EditLoanPageProps) {
  const { batchId } = await params;
  const query = toSearchParams(await searchParams);
  const oldLoanNumber = query.get('loan') ?? '';
  if (oldLoanNumber === '') notFound();
  const paging = parseOpeningLinePaging(query);
  const back = backToOpeningLoans(batchId);
  return (
    <OpeningDetailFormPage
      batchId={batchId}
      back={back}
      title="Edit loan"
      description={`Loan ${oldLoanNumber} of the old books.`}
    >
      {async ({ batch, organisationId }) => {
        const read = await load(findLoanOpening(batchId, { ...paging, oldLoanNumber }));
        if (!read.ok) {
          return (
            <Paper>
              <ErrorState problem={read.problem} />
            </Paper>
          );
        }
        const line = read.value;
        if (line === null) {
          return (
            <Paper sx={{ p: 6, display: 'grid', gap: 3 }}>
              <Typography>
                This loan is no longer where it was on the list. Open it again from there.
              </Typography>
              <Typography>
                <NextLink href={back.href}>{back.label}</NextLink>
              </Typography>
            </Paper>
          );
        }
        return (
          <LoanOpeningWizard
            batchId={batch.id}
            currencyCode={line.currencyCode}
            openingDate={fromWireDate(batch.openingDate)}
            products={null}
            moreProducts={false}
            editing={{
              line: {
                memberId: line.memberId,
                productId: line.productId,
                oldLoanNumber,
                page: String(paging.page),
                size: String(paging.size),
              },
              values: valuesOf(line),
            }}
            cancelHref={hrefWith(back.href, new URLSearchParams(), {
              page: paging.page === 0 ? null : String(paging.page),
              size: query.get('size') === null ? null : String(paging.size),
            })}
            contextOrganisationId={organisationId}
          />
        );
      }}
    </OpeningDetailFormPage>
  );
}
