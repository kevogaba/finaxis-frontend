import type { Metadata } from 'next';
import Alert from '@mui/material/Alert';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { DepositProblemPage } from '@/modules/deposits/components/deposit-problem';
import { DeclareInterestForm } from '@/modules/deposits/interest/components/interest-forms';
import { bylawsNote, preparesInterest } from '@/modules/deposits/interest/interest-rules';
import {
  endedYears,
  interestBylaws,
  interestProducts,
  interestSurpluses,
} from '@/modules/deposits/interest/interest-service';
import { depositsToday } from '@/modules/deposits/products/deposit-product-service';

const TITLE = 'Declare interest';
const EYEBROW = 'Deposits and savings · Yearly interest';
export const metadata: Metadata = { title: TITLE };

/** The rate of a year that is over. */
export default async function DeclareInterestPage() {
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const refused = (description: string) => (
    <DepositProblemPage eyebrow={EYEBROW} title={TITLE} problem={null} description={description} />
  );
  if (!preparesInterest(holder)) return refused("Your role doesn't let you declare interest.");
  const [products, years, bylaws, surpluses] = await Promise.all([
    interestProducts(holder),
    depositsToday(holder).then((today) => endedYears(holder, today)),
    interestBylaws(holder),
    interestSurpluses(holder),
  ]);
  if (products === null) {
    return refused('The member deposit products couldn’t be read, or your role can’t see them.');
  }
  if (years === null) {
    return refused(
      'The financial years couldn’t be read, or your role can’t see them. They are in Accounting.',
    );
  }
  const source = bylaws === null ? null : (bylaws.depositInterestSource ?? 'EXPENSE');
  const missing =
    products.options.length === 0
      ? {
          title: 'No member deposit products',
          description: 'Create one and get its rules approved first.',
        }
      : years.length === 0
        ? {
            title: 'No year is over yet',
            description:
              'Interest is declared for a financial year of the books, once its last day has passed.',
          }
        : null;
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title={TITLE}
        description="For member deposits only. Savings earn theirs every day."
      />
      {missing ? (
        <Paper>
          <EmptyState {...missing} />
        </Paper>
      ) : (
        <PageStack>
          <Alert severity="info" role="note">
            {bylawsNote(bylaws)}
          </Alert>
          {products.more && (
            <Alert severity="info" role="note">
              Only the first 100 products are listed.
            </Alert>
          )}
          <SectionCard
            title="Year and rate"
            description="Every member’s share is worked out first. Nothing is recorded or paid until it is approved."
          >
            <DeclareInterestForm
              products={products.options}
              years={years}
              // The by-laws of the year decide, and may differ from today's: offer what there is.
              surpluses={source === 'SURPLUS' || surpluses.length > 0 ? surpluses : null}
              contextOrganisationId={selected.context.organization.id}
            />
          </SectionCard>
        </PageStack>
      )}
    </>
  );
}
