import type { Metadata } from 'next';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { fromWireDate, toWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { formatBusinessDate } from '@/lib/format';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';
import { LoanCost } from '@/modules/lending/products/components/loan-cost';
import { QuoteForm } from '@/modules/lending/products/components/quote-form';
import { formatMoney, viewsProducts } from '@/modules/lending/products/loan-product-rules';
import {
  getLoanProduct,
  getLoanQuote,
  getLoanVersion,
  listLoanProducts,
} from '@/modules/lending/products/loan-product-service';
import {
  amountBounds,
  instalmentBounds,
  NO_PROMISE,
  questionOf,
  quoteProblem,
} from '@/modules/lending/products/loan-quote-rules';

export const metadata: Metadata = { title: 'Loan calculator' };

const FIELDS = { amount: 'amount', instalments: 'instalments', starts_on: 'startsOn' } as const;
const fieldOf = (field: string | undefined) =>
  field !== undefined && field in FIELDS ? FIELDS[field as keyof typeof FIELDS] : null;

interface CalculatorPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** What a loan under a product's rules of today would cost a member. */
export default async function CalculatorPage({ searchParams }: CalculatorPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const header = (
    <PageHeader
      eyebrow="Loans"
      title="Calculator"
      description={`What a loan would cost. ${NO_PROMISE}`}
    />
  );
  if (!viewsProducts(permissionHolder(selected.profile))) {
    return (
      <>
        {header}
        <ForbiddenState title="No loans access" description="Ask an administrator for access." />
      </>
    );
  }
  const [products, day] = await Promise.all([
    load(listLoanProducts({ page: 0, size: 100 })),
    load(getBusinessDate()),
  ]);
  if (!products.ok) {
    return (
      <>
        {header}
        <ErrorState problem={products.problem} />
      </>
    );
  }
  const { items } = products.value;
  const asked = params.get('product');
  // A product's own page links here, whether or not it is among the first 100.
  const named =
    asked === null || items.some(({ id }) => id === asked)
      ? null
      : await load(getLoanProduct(asked));
  const offered = [...items, ...(named?.ok ? [named.value] : [])].filter(
    ({ inForceId }) => inForceId !== null,
  );
  const product = offered.find(({ id }) => id === asked);
  const question = questionOf(params);
  const [version, quote] = await Promise.all([
    product?.inForceId ? load(getLoanVersion(product.inForceId)) : null,
    product?.inForceId && question ? load(getLoanQuote(product.inForceId, question)) : null,
  ]);
  const rules = version?.ok ? version.value : null;
  const refused = quote !== null && !quote.ok ? quote.problem : null;
  const field = fieldOf(refused?.field);
  const message = refused && rules ? quoteProblem(refused.field, rules) : null;
  const unread = version !== null && !version.ok ? version.problem : refused;
  // The platform starts on the business date when none is stated, so the form and the paper name it.
  const today = day.ok ? fromWireDate(day.value.date) : '';
  const startsOn = params.get('starts_on') ?? today;
  const [first] = offered;
  return (
    <>
      {header}
      {first === undefined ? (
        <EmptyState
          title="No loan to work out"
          description="A product can be worked out once its rules are in force."
        />
      ) : (
        <PageStack>
          <ListNavigationProvider>
            <SectionCard title="The loan">
              <QuoteForm
                // The form starts again from the address, such as after Back.
                key={params.toString()}
                products={offered.map(({ id, name, code }) => ({
                  value: id,
                  label: `${name} (${code})`,
                }))}
                moreProducts={products.value.page.totalItems > items.length}
                currencyCode={(product ?? first).currencyCode}
                defaults={{
                  product: product?.id ?? '',
                  amount: params.get('amount') ?? '',
                  instalments: params.get('instalments') ?? '',
                  startsOn,
                }}
                notes={
                  rules
                    ? {
                        amount: amountBounds(rules.rules, rules.currencyCode),
                        instalments: instalmentBounds(rules.rules),
                      }
                    : {}
                }
                refused={field && message ? { field, message } : null}
              />
            </SectionCard>
          </ListNavigationProvider>
          {unread !== null && message === null && <ErrorState problem={unread} />}
          {product && question && rules && quote?.ok && (
            <LoanCost
              quote={quote.value}
              frequency={rules.rules.frequency}
              organisationName={selected.context.organization.name}
              productName={product.name}
              question={`${formatMoney(quote.value.amount, quote.value.currencyCode)} in ${question.instalments} instalments, paid out ${
                startsOn === ''
                  ? 'today'
                  : `on ${formatBusinessDate(toWireDate(startsOn), 'short')}`
              }.`}
            />
          )}
        </PageStack>
      )}
    </>
  );
}
