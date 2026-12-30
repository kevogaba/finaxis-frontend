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
import { LeavingRateForm } from '@/modules/deposits/interest/components/interest-forms';
import { preparesInterest } from '@/modules/deposits/interest/interest-rules';
import { interestProducts } from '@/modules/deposits/interest/interest-service';

const TITLE = 'Propose a rate';
const EYEBROW = 'Deposits and savings · Yearly interest';
export const metadata: Metadata = { title: TITLE };

/** The rate for members who leave before the year's rate is declared. */
export default async function ProposeRatePage() {
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const products = preparesInterest(holder) ? await interestProducts(holder) : null;
  if (products === null) {
    return (
      <DepositProblemPage
        eyebrow={EYEBROW}
        title={TITLE}
        problem={null}
        description={
          preparesInterest(holder)
            ? 'The member deposit products couldn’t be read, or your role can’t see them.'
            : "Your role doesn't let you propose a rate."
        }
      />
    );
  }
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title={TITLE}
        description="For members who leave before the year’s rate is declared. It pays nobody else."
      />
      {products.options.length === 0 ? (
        <Paper>
          <EmptyState
            title="No member deposit products"
            description="Create one and get its rules approved first."
          />
        </Paper>
      ) : (
        <PageStack>
          {products.more && (
            <Alert severity="info" role="note">
              Only the first 100 products are listed.
            </Alert>
          )}
          <SectionCard title="Rate">
            <LeavingRateForm
              products={products.options}
              contextOrganisationId={selected.context.organization.id}
            />
          </SectionCard>
        </PageStack>
      )}
    </>
  );
}
