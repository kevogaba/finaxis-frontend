import type { Metadata } from 'next';
import Alert from '@mui/material/Alert';
import { PageStack } from '@/components/data-display/page-stack';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { DividendRatesForm } from '@/modules/shares/dividends/components/dividend-forms';
import { DividendProblem } from '@/modules/shares/dividends/components/dividend-problem';
import { readDraft } from '@/modules/shares/dividends/dividend-draft';
import { rateValues } from '@/modules/shares/dividends/dividend-schemas';
import { dividendProducts } from '@/modules/shares/dividends/dividend-service';

const TITLE = 'Change rates';
export const metadata: Metadata = { title: TITLE };

export default async function DividendRatesPage({
  params,
}: {
  params: Promise<{ dividendId: string }>;
}) {
  const { dividendId } = await params;
  const read = await readDraft(dividendId, TITLE);
  if ('failure' in read) return read.failure;
  const products = await load(
    dividendProducts(read.dividend.rates.map(({ productId }) => productId)),
  );
  if (!products.ok) {
    return (
      <DividendProblem
        title={TITLE}
        problem={products.problem}
        description="You also need to see share products to set a rate for each. Ask your administrator."
      />
    );
  }
  return (
    <>
      <PageHeader
        eyebrow="Shares · Dividends"
        title={TITLE}
        description="Every account’s dividend is worked out again from the new rates."
      />
      <PageStack>
        {products.value.more && (
          <Alert severity="info" role="note">
            Only the first 100 share products and those with a rate already are listed.
          </Alert>
        )}
        <DividendRatesForm
          dividendId={dividendId}
          products={products.value.products}
          rates={rateValues(products.value.products, read.dividend.rates)}
          contextOrganisationId={read.contextOrganisationId}
        />
      </PageStack>
    </>
  );
}
