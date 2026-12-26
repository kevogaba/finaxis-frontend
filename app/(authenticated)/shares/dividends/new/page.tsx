import type { Metadata } from 'next';
import Alert from '@mui/material/Alert';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { PageStack } from '@/components/data-display/page-stack';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { DeclareDividendForm } from '@/modules/shares/dividends/components/dividend-forms';
import { DividendProblem } from '@/modules/shares/dividends/components/dividend-problem';
import { preparesDividends } from '@/modules/shares/dividends/dividend-rules';
import { rateValues } from '@/modules/shares/dividends/dividend-schemas';
import { dividendProducts, surplusOptions } from '@/modules/shares/dividends/dividend-service';
import { SHARE_PRODUCT_VIEW } from '@/modules/shares/shares-permissions';

const TITLE = 'Declare dividend';
export const metadata: Metadata = { title: TITLE };

export default async function NewDividendPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!preparesDividends(holder)) {
    return (
      <DividendProblem
        title={TITLE}
        problem={null}
        description="Your role doesn't let you declare dividends."
      />
    );
  }
  if (!canTenantWide(holder, SHARE_PRODUCT_VIEW)) {
    return (
      <DividendProblem
        title={TITLE}
        problem={null}
        description="You also need to see share products to set a rate for each. Ask your administrator."
      />
    );
  }
  const [surpluses, products] = await Promise.all([
    load(surplusOptions(holder)),
    load(dividendProducts()),
  ]);
  if (!surpluses.ok) return <DividendProblem title={TITLE} problem={surpluses.problem} />;
  if (!products.ok) return <DividendProblem title={TITLE} problem={products.problem} />;
  if (surpluses.value.kind === 'forbidden') {
    return (
      <DividendProblem
        title={TITLE}
        problem={null}
        description="You also need to see how the surplus was appropriated in Accounting. Ask your administrator."
      />
    );
  }
  const { options, more } = surpluses.value;
  const ready = options.length > 0 && products.value.products.length > 0;
  return (
    <>
      <PageHeader
        eyebrow="Shares · Dividends"
        title={TITLE}
        description="Choose the surplus and set a rate for each share product. Your by-laws decide who earns it and how it is worked out."
      />
      {ready ? (
        <PageStack>
          {more && (
            <Alert severity="info" role="note">
              Only the ten newest posted appropriations are looked at.
            </Alert>
          )}
          {products.value.more && (
            <Alert severity="info" role="note">
              Only the first 100 share products are listed.
            </Alert>
          )}
          <DeclareDividendForm
            surpluses={options}
            products={products.value.products}
            rates={rateValues(products.value.products)}
            contextOrganisationId={selected.context.organization.id}
          />
        </PageStack>
      ) : (
        <Paper>
          {options.length === 0 ? (
            <EmptyState
              title="No surplus is set aside for a dividend"
              description="In Accounting, post an appropriation of the year’s surplus with an amount for a dividend. One that already has a dividend isn’t offered again."
            />
          ) : (
            <EmptyState
              title="No share products"
              description="Create a share product and get its terms approved first."
            />
          )}
        </Paper>
      )}
    </>
  );
}
