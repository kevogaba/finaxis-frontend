import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { readFunctionalCurrency } from '@/modules/accounting/journals/account-options';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { NewTillForm } from '@/modules/payments/tills/components/till-forms';
import { managesTills } from '@/modules/payments/tills/till-rules';
import { tillBranchChoices } from '@/modules/payments/tills/till-service';

export const metadata: Metadata = { title: 'New till' };

const TITLE = 'New till';

export default async function NewTillPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!managesTills(holder)) {
    return (
      <PaymentsProblem
        section="Tills and cash"
        title={TITLE}
        problem={null}
        description="Your role doesn't let you add tills."
      />
    );
  }
  const [branches, currencyCode] = await Promise.all([
    tillBranchChoices(holder),
    readFunctionalCurrency(holder, 'when needed'),
  ]);
  return (
    <>
      <PageHeader
        eyebrow="Payments · Tills and cash"
        title={TITLE}
        description="It starts empty and can be used at once. Its kind, branch and code never change."
      />
      {branches.options.length === 0 ? (
        <Paper>
          <EmptyState
            title="Branches can't be read"
            description="A till belongs to a branch. Ask your administrator for the permission to view branches, or try again."
          />
        </Paper>
      ) : (
        <SectionCard title="The till">
          <NewTillForm
            currencyCode={currencyCode}
            branches={branches}
            contextOrganisationId={selected.context.organization.id}
          />
        </SectionCard>
      )}
    </>
  );
}
