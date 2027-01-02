import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { formatBusinessDate } from '@/lib/format';
import { readFunctionalCurrency } from '@/modules/accounting/journals/account-options';
import { CapitalForm } from '@/modules/lending/capital/components/capital-form';
import { proposesCapital } from '@/modules/lending/capital/capital-rules';
import { getCurrentCapital } from '@/modules/lending/capital/capital-service';

export const metadata: Metadata = { title: 'Add core capital' };

const EYEBROW = 'Loans · Core capital';
const TITLE = 'Add core capital';

/** The society's core capital on a day, which a second person approves. */
export default async function NewCapitalPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!proposesCapital(holder)) {
    return (
      <RecordProblemPage
        eyebrow={EYEBROW}
        title={TITLE}
        problem={null}
        description="Your role doesn't let you add a core capital figure."
      />
    );
  }
  const current = await load(getCurrentCapital());
  if (!current.ok) {
    return <RecordProblemPage eyebrow={EYEBROW} title={TITLE} problem={current.problem} />;
  }
  const { inUse, pending } = current.value;
  const currencyCode =
    (pending ?? inUse)?.currencyCode ?? (await readFunctionalCurrency(holder, 'when needed'));
  if (currencyCode === null) {
    return (
      <RecordProblemPage
        eyebrow={EYEBROW}
        title={TITLE}
        problem={null}
        description="Your role doesn't let you read the institution's currency. Ask for a role that views its settings or its chart of accounts."
      />
    );
  }
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title={TITLE}
        description="Loans are checked against the approved figure of the latest date. Someone else approves this one first."
      />
      {pending === null ? (
        <CapitalForm
          currencyCode={currencyCode}
          contextOrganisationId={selected.context.organization.id}
        />
      ) : (
        <Paper>
          <EmptyState
            title="Another figure is waiting"
            description={`The figure of ${formatBusinessDate(pending.asOf, 'long')} must be decided or withdrawn before you add another.`}
          />
        </Paper>
      )}
    </>
  );
}
