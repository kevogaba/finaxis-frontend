import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import Typography from '@mui/material/Typography';
import { trimTrailingZeros } from '@/lib/accounting/money';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import type { ProblemView } from '@/lib/api/problem';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { OpeningDetailFormPage } from '@/modules/accounting/opening-balances/components/opening-detail-form-page';
import { parseOpeningLinePaging } from '@/modules/accounting/opening-balances/opening-query';
import { SavingsOpeningForm } from '@/modules/deposits/openings/components/savings-opening-form';
import { ROLL_INSTRUCTIONS } from '@/modules/deposits/openings/deposit-opening-contract';
import {
  backToOpenings,
  termKindOf,
  termKindOfLine,
} from '@/modules/deposits/openings/deposit-opening-rules';
import {
  findSavingsOpening,
  openingProducts,
} from '@/modules/deposits/openings/deposit-opening-service';

export const metadata: Metadata = { title: 'Edit savings account' };

interface EditSavingsAccountPageProps {
  params: Promise<{ batchId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const isoOrBlank = (date: string | null | undefined) => (date ? fromWireDate(date) : '');

const Failed = ({ problem }: { problem: ProblemView }) => (
  <Paper>
    <ErrorState problem={problem} />
  </Paper>
);

/** One savings account of a draft, found on the page of the list it was opened from. */
export default async function EditSavingsAccountPage({
  params,
  searchParams,
}: EditSavingsAccountPageProps) {
  const { batchId } = await params;
  const query = toSearchParams(await searchParams);
  const productId = query.get('product') ?? '';
  const oldAccountNumber = query.get('account') ?? '';
  if (!UUID_PATTERN.test(productId) || oldAccountNumber === '') notFound();
  const paging = parseOpeningLinePaging(query);
  const back = backToOpenings('savings', batchId);
  const listHref = hrefWith(back.href, new URLSearchParams(), {
    page: paging.page === 0 ? null : String(paging.page),
    size: query.get('size') === null ? null : String(paging.size),
  });
  return (
    <OpeningDetailFormPage
      batchId={batchId}
      back={back}
      title="Edit savings account"
      description={`Account ${oldAccountNumber} of the old books.`}
    >
      {async ({ batch, holder, organisationId }) => {
        const [read, products] = await Promise.all([
          load(findSavingsOpening(batchId, { ...paging, productId, oldAccountNumber })),
          load(openingProducts('savings', holder)),
        ]);
        if (!read.ok) return <Failed problem={read.problem} />;
        if (!products.ok) return <Failed problem={products.problem} />;
        const line = read.value;
        if (line === null) {
          return (
            <Paper sx={{ p: 6, display: 'grid', gap: 3 }}>
              <Typography>
                This account is no longer where it was on the list. Open it again from there.
              </Typography>
              <Typography>
                <NextLink href={back.href}>{back.label}</NextLink>
              </Typography>
            </Paper>
          );
        }
        const product = products.value?.products.find(({ code }) => code === line.productCode);
        return (
          <SectionCard title={product ? `${product.name} (${product.code})` : line.productCode}>
            <SavingsOpeningForm
              line={{
                batchId: batch.id,
                memberId: line.memberId,
                productId: line.productId,
                oldAccountNumber,
                page: String(paging.page),
                size: String(paging.size),
              }}
              values={{
                amount: line.amount,
                lastActivityOn: isoOrBlank(line.lastActivityOn),
                accruedInterest: line.accruedInterest ?? '',
                ratePercent: line.term ? trimTrailingZeros(line.term.ratePercent) : '',
                placedOn: isoOrBlank(line.term?.placedOn),
                maturesOn: isoOrBlank(line.term?.maturesOn),
                instruction:
                  ROLL_INSTRUCTIONS.find((value) => value === line.term?.instruction) ?? '',
              }}
              term={product ? termKindOf(product.type) : termKindOfLine(line)}
              currencyCode={line.currencyCode}
              openingDate={fromWireDate(batch.openingDate)}
              cancelHref={listHref}
              contextOrganisationId={organisationId}
            />
          </SectionCard>
        );
      }}
    </OpeningDetailFormPage>
  );
}
